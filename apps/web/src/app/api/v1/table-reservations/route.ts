import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

const ACTIVE_STATUSES = ["HELD", "CONFIRMED", "SEATED"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

function localTimeInBaku(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(value);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

function localDateInBaku(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

function validDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function apiError(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return apiError("UNAUTHORIZED", "Rezervasiyalarınızı görmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return apiError("PERSISTENCE_DISABLED", "Masa rezervasiyası üçün PostgreSQL aktiv olmalıdır.", 503);

  const databaseUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!databaseUser) return NextResponse.json({ items: [] });
  const items = await prisma.tableReservation.findMany({
    where: { userId: databaseUser.id },
    include: {
      venue: { select: { id: true, name: true, slug: true, coverUrl: true } },
      table: { select: { name: true, area: true } },
      qrCheckIn: { select: { checkedInAt: true } },
    },
    orderBy: [{ reservationDate: "desc" }, { startsAt: "desc" }],
    take: 50,
  });
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return apiError("UNAUTHORIZED", "Masa rezervasiyası üçün daxil olun.", 401);
  if (user.role !== "CUSTOMER") return apiError("FORBIDDEN", "Bu əməliyyat yalnız müştərilər üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return apiError("PERSISTENCE_DISABLED", "Masa rezervasiyası üçün PostgreSQL aktiv olmalıdır.", 503);

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return apiError("IDEMPOTENCY_KEY_REQUIRED", "8-128 simvolluq Idempotency-Key başlığı tələb olunur.", 400);
  }

  let body: unknown;
  try { body = await request.json(); } catch { return apiError("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return apiError("BAD_REQUEST", "Rezervasiya məlumatları tələb olunur.", 400);
  const input = body as Record<string, unknown>;
  const venueId = typeof input.venueId === "string" ? input.venueId : "";
  const tableId = typeof input.tableId === "string" ? input.tableId : undefined;
  const date = typeof input.date === "string" ? input.date : "";
  const startsAt = typeof input.startsAt === "string" ? new Date(input.startsAt) : new Date(Number.NaN);
  const endsAt = typeof input.endsAt === "string" ? new Date(input.endsAt) : new Date(Number.NaN);
  const partySize = Number(input.partySize);
  const customerNote = typeof input.customerNote === "string" ? input.customerNote.trim().slice(0, 1000) : null;

  if (!venueId || !validDate(date) || Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) ||
      startsAt <= new Date() || endsAt <= startsAt || endsAt.getTime() - startsAt.getTime() > 4 * 60 * 60 * 1000 ||
      !Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
    return apiError("VALIDATION_ERROR", "Restoran, gələcək tarix, düzgün vaxt intervalı və 1-30 arası qonaq sayı daxil edin.", 422);
  }
  if (localDateInBaku(startsAt) !== date || localDateInBaku(endsAt) !== date) {
    return apiError("DATE_MISMATCH", "Rezervasiya başlanğıcı və sonu seçilmiş Bakı tarixinə düşməlidir.", 422);
  }

  const databaseUser = await prisma.user.upsert({
    where: { phone: user.phone },
    update: { name: user.name || `Müştəri ${user.phone.slice(-4)}`, isVerified: true },
    create: { phone: user.phone, name: user.name || `Müştəri ${user.phone.slice(-4)}`, isVerified: true, role: "CUSTOMER" },
    select: { id: true },
  });

  const previous = await prisma.tableReservation.findUnique({ where: { idempotencyKey } });
  if (previous) {
    const sameRequest =
      previous.userId === databaseUser.id &&
      previous.venueId === venueId &&
      previous.reservationDate.toISOString().slice(0, 10) === date &&
      previous.startsAt.getTime() === startsAt.getTime() &&
      previous.endsAt.getTime() === endsAt.getTime() &&
      previous.partySize === partySize &&
      previous.customerNote === customerNote &&
      (!tableId || previous.tableId === tableId);
    if (!sameRequest) return apiError("IDEMPOTENCY_CONFLICT", "Idempotency-Key fərqli rezervasiya məlumatları ilə təkrar istifadə edilib.", 409);
    return NextResponse.json({ ...previous, qrTokenRequired: true }, { status: 200 });
  }

  const venue = await prisma.venue.findFirst({
    where: { id: venueId, status: "APPROVED", category: "RESTAURANT" },
    select: { id: true },
  });
  if (!venue) return apiError("VENUE_NOT_FOUND", "Təsdiqlənmiş restoran tapılmadı.", 404);

  const dateValue = new Date(`${date}T00:00:00.000Z`);
  const specialHours = await prisma.specialOpeningHour.findUnique({
    where: { venueId_date: { venueId, date: dateValue } },
  });
  const weekday = dateValue.getUTCDay();
  const hours = specialHours ?? await prisma.openingHour.findUnique({
    where: { venueId_weekday: { venueId, weekday } },
  });
  if (!hours || hours.isClosed || !hours.opensAt || !hours.closesAt) {
    return apiError("VENUE_CLOSED", "Restoran seçilmiş tarixdə bağlıdır və ya iş saatları təyin edilməyib.", 409);
  }
  const localStart = localTimeInBaku(startsAt);
  const localEnd = localTimeInBaku(endsAt);
  if (!TIME_RE.test(localStart) || !TIME_RE.test(localEnd) || localStart < hours.opensAt || localEnd > hours.closesAt || localEnd <= localStart) {
    return apiError("OUTSIDE_OPENING_HOURS", "Rezervasiya restoranın iş saatlarına uyğun deyil.", 422);
  }

  // Expire old holds before searching. The exclusion constraint remains the final concurrency guard.
  await prisma.tableReservation.updateMany({
    where: { venueId, status: "HELD", expiresAt: { lte: new Date() } },
    data: { status: "EXPIRED" },
  });

  const candidates = await prisma.restaurantTable.findMany({
    where: {
      venueId,
      isActive: true,
      minCapacity: { lte: partySize },
      capacity: { gte: partySize },
      ...(tableId ? { id: tableId } : {}),
      reservations: {
        none: {
          status: { in: [...ACTIVE_STATUSES] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      },
    },
    orderBy: [{ capacity: "asc" }, { name: "asc" }],
    take: 1,
  });
  const table = candidates[0];
  if (!table) return apiError("NO_TABLE_AVAILABLE", "Bu vaxt və qonaq sayı üçün boş masa yoxdur.", 409);

  try {
    const qrToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(qrToken).digest("hex");
    const reservation = await prisma.$transaction(async (tx) => {
      const created = await tx.tableReservation.create({
        data: {
          bookingCode: `IST-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`,
          userId: databaseUser.id,
          venueId,
          tableId: table.id,
          reservationDate: dateValue,
          startsAt,
          endsAt,
          partySize,
          status: "CONFIRMED",
          idempotencyKey,
          customerNote,
          qrCheckIn: { create: { tokenHash } },
        },
        include: { venue: { select: { name: true } }, table: { select: { name: true } } },
      });
      await tx.notification.create({
        data: {
          userId: databaseUser.id,
          type: "BOOKING_UPDATE",
          title: "Rezervasiyanız təsdiqləndi",
          body: `${created.venue.name} restoranında ${created.table.name} masası üçün rezervasiyanız təsdiqləndi.`,
          data: { tableReservationId: created.id, bookingCode: created.bookingCode },
        },
      });
      await tx.loyaltyAccount.upsert({
        where: { userId: databaseUser.id },
        create: { userId: databaseUser.id },
        update: {},
      });
      return created;
    });
    // The raw token is returned once. Only its SHA-256 hash is stored in PostgreSQL.
    return NextResponse.json({ ...reservation, qrToken }, { status: 201 });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";

    // A concurrent request with the same key may win the unique-index race after
    // both requests pass the initial lookup. Resolve that race as an idempotent replay.
    if (code === "P2002") {
      const racedReservation = await prisma.tableReservation.findUnique({ where: { idempotencyKey } });
      if (racedReservation) {
        const sameRequest =
          racedReservation.userId === databaseUser.id &&
          racedReservation.venueId === venueId &&
          racedReservation.reservationDate.toISOString().slice(0, 10) === date &&
          racedReservation.startsAt.getTime() === startsAt.getTime() &&
          racedReservation.endsAt.getTime() === endsAt.getTime() &&
          racedReservation.partySize === partySize &&
          racedReservation.customerNote === customerNote &&
          (!tableId || racedReservation.tableId === tableId);

        if (!sameRequest) {
          return apiError("IDEMPOTENCY_CONFLICT", "Idempotency-Key fərqli rezervasiya məlumatları ilə təkrar istifadə edilib.", 409);
        }
        return NextResponse.json({ ...racedReservation, qrTokenRequired: true }, { status: 200 });
      }
      // A different unique constraint (for example booking-code collision) is not
      // an availability conflict and must remain visible to error handling.
      throw error;
    }

    const isTableOverlap =
      code === "P2004" &&
      error instanceof Error &&
      /table_reservations_no_overlap/i.test(error.message);
    const isPostgresExclusion =
      error instanceof Error &&
      /table_reservations_no_overlap|23P01|exclusion.*overlap/i.test(error.message);

    if (isTableOverlap || isPostgresExclusion) {
      return apiError("NO_TABLE_AVAILABLE", "Bu masa artıq başqa rezervasiya tərəfindən tutulub. Başqa vaxt seçin.", 409);
    }
    throw error;
  }
}
