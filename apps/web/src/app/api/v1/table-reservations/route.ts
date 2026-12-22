import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { decodeReservationCursor, encodeReservationCursor, reservationCursorWhere } from "@/lib/reservationPagination";
import { isTableReservationDurationAllowed } from "../../../../lib/tableReservationPolicy";
import { addCalendarDays, isWithinOpeningHours, localDateInTimeZone } from "@/lib/openingHours";

const ACTIVE_STATUSES = ["HELD", "CONFIRMED", "SEATED"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  if (!databaseUser) return NextResponse.json({ items: [], nextCursor: null, hasMore: false });
  const params = request.nextUrl.searchParams;
  const fromRaw = params.get("from");
  const toRaw = params.get("to");
  const parseFilterDate = (value: string | null) => {
    if (!value) return undefined;
    if (!DATE_RE.test(value)) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
  };
  const from = parseFilterDate(fromRaw);
  const to = parseFilterDate(toRaw);
  if (from === null || to === null || (from && to && from > to)) return apiError("INVALID_DATE_RANGE", "Tarix aralığı YYYY-MM-DD formatında olmalıdır.", 400);
  const status = params.get("status");
  const validStatuses = ["HELD", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "EXPIRED", "NO_SHOW"];
  if (status && !validStatuses.includes(status)) return apiError("INVALID_STATUS", "Rezervasiya statusu düzgün deyil.", 400);
  const partySizeRaw = params.get("partySize");
  const partySize = partySizeRaw === null ? undefined : Number(partySizeRaw);
  if (partySizeRaw !== null && (!Number.isInteger(partySize) || partySize! < 1 || partySize! > 30)) return apiError("INVALID_PARTY_SIZE", "Qonaq sayı 1-30 aralığında tam ədəd olmalıdır.", 400);
  const startsAfterRaw = params.get("startsAfter");
  const startsBeforeRaw = params.get("startsBefore");
  const startsAfter = startsAfterRaw ? new Date(startsAfterRaw) : undefined;
  const startsBefore = startsBeforeRaw ? new Date(startsBeforeRaw) : undefined;
  if ((startsAfterRaw && Number.isNaN(startsAfter?.getTime())) || (startsBeforeRaw && Number.isNaN(startsBefore?.getTime())) || (startsAfter && startsBefore && startsAfter > startsBefore)) return apiError("INVALID_TIME_RANGE", "Başlama vaxtı aralığı düzgün deyil.", 400);
  const pageSizeRaw = params.get("pageSize");
  const pageSize = pageSizeRaw === null ? 25 : Number(pageSizeRaw);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return apiError("INVALID_PAGE_SIZE", "pageSize 1-100 aralığında olmalıdır.", 400);
  const cursor = decodeReservationCursor(params.get("cursor"));
  if (cursor === undefined) return apiError("INVALID_CURSOR", "Səhifələmə göstəricisi düzgün deyil. Siyahını yenidən yükləyin.", 400);
  const rows = await prisma.tableReservation.findMany({
    where: {
      userId: databaseUser.id,
      ...(from || to ? { reservationDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(status ? { status: status as "HELD" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "EXPIRED" | "NO_SHOW" } : {}),
      ...(partySize ? { partySize } : {}),
      ...(startsAfter || startsBefore ? { startsAt: { ...(startsAfter ? { gte: startsAfter } : {}), ...(startsBefore ? { lte: startsBefore } : {}) } } : {}),
      ...(cursor ? { AND: [reservationCursorWhere(cursor, "desc")] } : {}),
    },
    include: {
      venue: { select: { id: true, name: true, slug: true, coverUrl: true, coverImageStatus: true, timeZone: true } },
      table: { select: { name: true, area: true } },
      qrCheckIn: { select: { checkedInAt: true } },
    },
    orderBy: [{ reservationDate: "desc" }, { startsAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
  });
  const hasMore = rows.length > pageSize;
  const items = hasMore ? rows.slice(0, pageSize) : rows;
  const last = items.at(-1);
  const nextCursor = hasMore && last ? encodeReservationCursor({
    reservationDate: last.reservationDate.toISOString().slice(0, 10),
    startsAt: last.startsAt.toISOString(),
    id: last.id,
  }) : null;
  return NextResponse.json({
    items: items.map(({ venue, ...reservation }) => ({
      ...reservation,
      venue: { ...venue, coverUrl: venue.coverImageStatus === "APPROVED" ? venue.coverUrl : null, coverImageStatus: undefined },
    })),
    nextCursor,
    hasMore,
    pageSize,
  });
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
  const databaseUser = await prisma.user.upsert({
    where: { phone: user.phone },
    update: { name: user.name || `Müştəri ${user.phone.slice(-4)}`, isVerified: true },
    create: { phone: user.phone, name: user.name || `Müştəri ${user.phone.slice(-4)}`, isVerified: true, role: "CUSTOMER" },
    select: { id: true },
  });

  try {
    // Serialize requests sharing the same idempotency key before availability is read.
    // This ensures a retry sees the committed winner instead of a false "no table" result.
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ locked: boolean }>>`
        SELECT pg_advisory_xact_lock(hashtextextended(${idempotencyKey}, 0)) IS NULL AS locked
      `;

      const previous = await tx.tableReservation.findUnique({ where: { idempotencyKey } });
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
        return sameRequest
          ? { kind: "replay" as const, reservation: previous }
          : { kind: "error" as const, code: "IDEMPOTENCY_CONFLICT", message: "Idempotency-Key fərqli rezervasiya məlumatları ilə təkrar istifadə edilib.", status: 409 };
      }

      const venue = await tx.venue.findFirst({
        where: { id: venueId, status: "APPROVED", category: "RESTAURANT" },
        select: { id: true, timeZone: true },
      });
      if (!venue) {
        return { kind: "error" as const, code: "VENUE_NOT_FOUND", message: "Təsdiqlənmiş restoran tapılmadı.", status: 404 };
      }

      const tablePolicy = await tx.tableReservationPolicy.findUnique({ where: { venueId } });
      const durationMinutes = Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000);
      const minimumDuration = tablePolicy?.minimumDurationMinutes ?? 60;
      const maximumDuration = tablePolicy?.maximumDurationMinutes ?? 240;
      const turnoverBufferMinutes = tablePolicy?.turnoverBufferMinutes ?? 0;
      const candidateBlockedUntil = new Date(endsAt.getTime() + turnoverBufferMinutes * 60_000);
      if (!isTableReservationDurationAllowed(durationMinutes, {
        minimumDurationMinutes: minimumDuration,
        maximumDurationMinutes: maximumDuration,
      })) {
        return {
          kind: "error" as const,
          code: "DURATION_POLICY_VIOLATION",
          message: `Bu restoran üçün rezervasiya müddəti ${minimumDuration}-${maximumDuration} dəqiqə aralığında, 30 dəqiqəlik addımlarla olmalıdır.`,
          status: 422,
        };
      }

      const dateValue = new Date(`${date}T00:00:00.000Z`);
      const previousDate = addCalendarDays(date, -1);
      const previousDateValue = new Date(previousDate + "T00:00:00.000Z");
      const [specialHours, previousSpecialHours] = await Promise.all([
        tx.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: dateValue } } }),
        tx.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: previousDateValue } } }),
      ]);
      const [weeklyHours, previousWeeklyHours] = await Promise.all([
        tx.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: dateValue.getUTCDay() } } }),
        tx.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: previousDateValue.getUTCDay() } } }),
      ]);
      const hours = specialHours ?? weeklyHours;
      const previousHours = previousSpecialHours ?? previousWeeklyHours;
      const localStartDate = localDateInTimeZone(startsAt, venue.timeZone);
      const currentHoursMatch = Boolean(hours && !hours.isClosed && hours.opensAt && hours.closesAt &&
        localStartDate === date && isWithinOpeningHours(date, startsAt, endsAt, hours.opensAt, hours.closesAt, venue.timeZone));
      const previousHoursMatch = Boolean(!specialHours && previousHours && !previousHours.isClosed && previousHours.opensAt && previousHours.closesAt &&
        localStartDate === date && isWithinOpeningHours(date, startsAt, endsAt, previousHours.opensAt, previousHours.closesAt, venue.timeZone, -1));
      if (!currentHoursMatch && !previousHoursMatch) {
        if ((!hours || hours.isClosed || !hours.opensAt || !hours.closesAt) &&
            (!previousHours || previousHours.isClosed || !previousHours.opensAt || !previousHours.closesAt)) {
          return { kind: "error" as const, code: "VENUE_CLOSED", message: "Restoran seçilmiş tarixdə bağlıdır və ya iş saatları təyin edilməyib.", status: 409 };
        }
        return { kind: "error" as const, code: "OUTSIDE_OPENING_HOURS", message: "Rezervasiya restoranın yerli saat qurşağında iş saatlarına uyğun deyil.", status: 422 };
      }

      const now = new Date();
      await tx.tableReservation.updateMany({
        where: { venueId, status: "HELD", expiresAt: { lte: now } },
        data: { status: "EXPIRED" },
      });

      const candidates = await tx.restaurantTable.findMany({
        where: {
          venueId,
          isActive: true,
          minCapacity: { lte: partySize },
          capacity: { gte: partySize },
          ...(tableId ? { id: tableId } : {}),
          reservations: {
            none: {
              status: { in: [...ACTIVE_STATUSES] },
              startsAt: { lt: candidateBlockedUntil },
              blockedUntil: { gt: startsAt },
            },
          },
        },
        orderBy: [{ capacity: "asc" }, { name: "asc" }],
        take: 1,
      });
      const table = candidates[0];
      if (!table) {
        return { kind: "error" as const, code: "NO_TABLE_AVAILABLE", message: "Bu vaxt və qonaq sayı üçün boş masa yoxdur.", status: 409 };
      }

      const qrToken = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(qrToken).digest("hex");
      const reservation = await tx.tableReservation.create({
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
          body: `${reservation.venue.name} restoranında ${reservation.table.name} masası üçün rezervasiyanız təsdiqləndi.`,
          data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
        },
      });
      await tx.loyaltyAccount.upsert({
        where: { userId: databaseUser.id },
        create: { userId: databaseUser.id },
        update: {},
      });
      return { kind: "created" as const, reservation, qrToken };
    });

    if (result.kind === "error") return apiError(result.code, result.message, result.status);
    if (result.kind === "replay") {
      return NextResponse.json({ ...result.reservation, qrTokenRequired: true }, { status: 200 });
    }
    // The raw token is returned once. Only its SHA-256 hash is stored in PostgreSQL.
    return NextResponse.json({ ...result.reservation, qrToken: result.qrToken }, { status: 201 });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";

    // Retain safe replay handling for a writer that does not use the advisory lock.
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
        if (!sameRequest) return apiError("IDEMPOTENCY_CONFLICT", "Idempotency-Key fərqli rezervasiya məlumatları ilə təkrar istifadə edilib.", 409);
        return NextResponse.json({ ...racedReservation, qrTokenRequired: true }, { status: 200 });
      }
      throw error;
    }

    const isPostgresExclusion =
      error instanceof Error &&
      /table_reservations_no_overlap|23P01|exclusion.*overlap/i.test(error.message);
    if (isPostgresExclusion) {
      return apiError("NO_TABLE_AVAILABLE", "Bu masa artıq başqa rezervasiya tərəfindən tutulub. Başqa vaxt seçin.", 409);
    }
    throw error;
  }
}
