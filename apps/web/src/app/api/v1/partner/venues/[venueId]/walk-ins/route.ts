import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { addCalendarDays, isWithinOpeningHours, localDateInTimeZone } from "@/lib/openingHours";
import { countAvailableTables } from "@/lib/tableAvailability";
import { isTableReservationDurationAllowed } from "../../../../../../../lib/tableReservationPolicy";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Walk-in qeydiyyatı üçün partnyor hesabına daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Walk-in qeydiyyatını yalnız restoran əməkdaşı edə bilər.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Walk-in qeydiyyatı üçün PostgreSQL aktiv olmalıdır.", 503);

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) return error("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key başlığı tələb olunur.", 400);

  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Walk-in məlumatları tələb olunur.", 422);
  const input = body as Record<string, unknown>;
  const customerName = typeof input.customerName === "string" ? input.customerName.trim() : "";
  const customerPhone = typeof input.customerPhone === "string" ? input.customerPhone.trim() : "";
  const partySize = Number(input.partySize);
  const durationInput = input.durationMinutes === undefined ? undefined : Number(input.durationMinutes);
  const requestedTableId = typeof input.tableId === "string" ? input.tableId : null;
  if (!customerName || customerName.length > 160 || (customerPhone && !/^\+[1-9]\d{7,14}$/.test(customerPhone)) ||
      !Number.isInteger(partySize) || partySize < 1 || partySize > 30 ||
      (durationInput !== undefined && !Number.isInteger(durationInput))) {
    return error("VALIDATION_ERROR", "Müştəri adı, telefon, qonaq sayı və müddət düzgün deyil.", 422);
  }

  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true, role: true } });
  if (!dbUser || (dbUser.role !== "VENUE_ADMIN" && dbUser.role !== "VENUE_STAFF")) return error("FORBIDDEN", "Restoran əməkdaşı hesabı tələb olunur.", 403);
  const { venueId } = await params;
  const venue = await prisma.venue.findFirst({
    where: { id: venueId, category: "RESTAURANT", status: "APPROVED", OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] },
    select: { id: true, timeZone: true },
  });
  if (!venue) return error("FORBIDDEN", "Bu restoran üçün walk-in qeydiyyatı icazəniz yoxdur.", 403);

  const policy = await prisma.tableReservationPolicy.findUnique({ where: { venueId } });
  const duration = durationInput ?? policy?.defaultDurationMinutes ?? 120;
  const minimumDuration = policy?.minimumDurationMinutes ?? 60, maximumDuration = policy?.maximumDurationMinutes ?? 240;
  if (!isTableReservationDurationAllowed(duration, { minimumDurationMinutes: minimumDuration, maximumDurationMinutes: maximumDuration })) {
    return error("DURATION_POLICY_VIOLATION", "Rezervasiya müddəti restoranın siyasətinə uyğun deyil.", 422);
  }

  const startsAt = new Date();
  const endsAt = new Date(startsAt.getTime() + duration * 60_000);
  const date = localDateInTimeZone(startsAt, venue.timeZone);
  const dateValue = new Date(date + "T00:00:00.000Z");
  const previousDate = addCalendarDays(date, -1), previousDateValue = new Date(previousDate + "T00:00:00.000Z");
  const [specialHours, previousSpecialHours] = await Promise.all([
    prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: dateValue } } }),
    prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: previousDateValue } } }),
  ]);
  const [weeklyHours, previousWeeklyHours] = await Promise.all([
    prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: dateValue.getUTCDay() } } }),
    prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: previousDateValue.getUTCDay() } } }),
  ]);
  const hours = specialHours ?? weeklyHours, previousHours = previousSpecialHours ?? previousWeeklyHours;
  const currentOpen = Boolean(hours && !hours.isClosed && hours.opensAt && hours.closesAt &&
    isWithinOpeningHours(date, startsAt, endsAt, hours.opensAt, hours.closesAt, venue.timeZone));
  const previousOpen = Boolean(!specialHours && previousHours && !previousHours.isClosed && previousHours.opensAt && previousHours.closesAt &&
    isWithinOpeningHours(date, startsAt, endsAt, previousHours.opensAt, previousHours.closesAt, venue.timeZone, -1));
  if (!currentOpen && !previousOpen) return error("VENUE_CLOSED", "Restoran hazırda bağlıdır və ya iş saatları düzgün təyin edilməyib.", 409);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.tableReservation.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.venueId !== venueId || existing.createdByUserId !== dbUser.id || existing.source !== "WALK_IN") return { kind: "conflict" as const };
        return { kind: "existing" as const, reservation: existing };
      }
      await tx.tableReservation.updateMany({ where: { venueId, status: "HELD", expiresAt: { lte: new Date() } }, data: { status: "EXPIRED" } });
      const buffer = policy?.turnoverBufferMinutes ?? 0;
      const candidateBlockedUntil = new Date(endsAt.getTime() + buffer * 60_000);
      const tables = await tx.restaurantTable.findMany({
        where: {
          venueId, isActive: true, minCapacity: { lte: partySize }, capacity: { gte: partySize },
          ...(requestedTableId ? { id: requestedTableId } : {}),
        },
        include: {
          reservations: {
            where: { status: { in: ["HELD", "CONFIRMED", "SEATED"] }, startsAt: { lt: candidateBlockedUntil }, blockedUntil: { gt: startsAt } },
            select: { startsAt: true, endsAt: true, blockedUntil: true },
          },
        },
        orderBy: [{ capacity: "asc" }, { name: "asc" }],
      });
      const selected = tables.find((table) => countAvailableTables([table], startsAt, endsAt, buffer) > 0);
      if (!selected) return { kind: "unavailable" as const };
      const reservation = await tx.tableReservation.create({
        data: {
          bookingCode: "IST-WI-" + randomUUID().slice(0, 8).toUpperCase(),
          userId: null, customerName, customerPhone: customerPhone || null,
          createdByUserId: dbUser.id, source: "WALK_IN", venueId, tableId: selected.id,
          reservationDate: dateValue, startsAt, endsAt, partySize, status: "SEATED", idempotencyKey,
        },
        include: { venue: { select: { id: true, name: true } }, table: { select: { id: true, name: true } } },
      });
      await tx.tableReservationAudit.create({
        data: {
          reservationId: reservation.id, actorUserId: dbUser.id, action: "WALK_IN_REGISTERED",
          fromStatus: null, toStatus: "SEATED",
          metadata: { source: "WALK_IN", partySize, tableId: selected.id, durationMinutes: duration },
        },
      });
      return { kind: "created" as const, reservation };
    });
    if (result.kind === "conflict") return error("IDEMPOTENCY_CONFLICT", "Bu Idempotency-Key başqa əməliyyat üçün istifadə olunub.", 409);
    if (result.kind === "unavailable") return error("NO_TABLE_AVAILABLE", "Bu qonaq sayı üçün hazırda uyğun boş masa yoxdur.", 409);
    return NextResponse.json({ reservation: result.reservation, idempotentReplay: result.kind === "existing" }, { status: result.kind === "created" ? 201 : 200 });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err) {
      const code = String(err.code);
      if (code === "P2002") {
        const replay = await prisma.tableReservation.findUnique({ where: { idempotencyKey } });
        if (replay && replay.venueId === venueId && replay.createdByUserId === dbUser.id && replay.source === "WALK_IN") {
          return NextResponse.json({ reservation: replay, idempotentReplay: true }, { status: 200 });
        }
        return error("IDEMPOTENCY_CONFLICT", "Bu walk-in əməliyyatı artıq qeydə alınıb.", 409);
      }
      if (code === "P2004" || ("message" in err && /exclusion|23P01/i.test(String(err.message)))) return error("TABLE_CONFLICT", "Masa eyni vaxtda başqa rezervasiya üçün tutuldu. Yenidən cəhd edin.", 409);
    }
    throw err;
  }
}
