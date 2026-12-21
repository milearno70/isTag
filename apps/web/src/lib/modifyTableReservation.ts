import { prisma } from "@/lib/prisma";
import { addCalendarDays, isWithinOpeningHours, localDateInTimeZone, localDateTimeToUtc } from "@/lib/openingHours";
import { isTableReservationDurationAllowed } from "./tableReservationPolicy";

export type ReservationModification = { date: string; startTime: string; endTime: string; partySize: number };
export type ModificationActor = { id: string; role: "CUSTOMER" | "PARTNER" };
type Failure = { ok: false; code: string; message: string; status: number };
type Result = Failure | { ok: true; reservation: unknown };
const ACTIVE_STATUSES = ["HELD", "CONFIRMED", "SEATED"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function modifyTableReservation(reservationId: string, actor: ModificationActor, input: ReservationModification): Promise<Result> {
  const parsedDate = DATE_RE.test(input.date) ? new Date(input.date + "T00:00:00.000Z") : new Date(Number.NaN);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== input.date ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) ||
      !Number.isInteger(input.partySize) || input.partySize < 1 || input.partySize > 30) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Gələcək tarix, düzgün vaxt və 1-30 arası qonaq sayı daxil edin.", status: 422 };
  }
  try {
    return await prisma.$transaction(async (tx): Promise<Result> => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM table_reservations WHERE id = ${reservationId}::uuid FOR UPDATE`;
      if (!locked.length) return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
      const reservation = await tx.tableReservation.findUnique({
        where: { id: reservationId },
        include: { venue: { select: { id: true, name: true, ownerId: true, timeZone: true, staff: { select: { id: true } } } } },
      });
      if (!reservation) return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
      const isCustomer = actor.role === "CUSTOMER" && reservation.userId === actor.id;
      const isPartner = actor.role === "PARTNER" && (reservation.venue.ownerId === actor.id || reservation.venue.staff.some((staff: { id: string }) => staff.id === actor.id));
      if (!isCustomer && !isPartner) return { ok: false, code: "FORBIDDEN", message: "Bu rezervasiyanı dəyişmək icazəniz yoxdur.", status: 403 };
      if (!["HELD", "CONFIRMED"].includes(reservation.status) || reservation.startsAt <= new Date()) return { ok: false, code: "INVALID_STATE", message: "Yalnız gələcək və aktiv rezervasiyanı dəyişmək olar.", status: 409 };
      if (reservation.source === "WALK_IN" && isCustomer) return { ok: false, code: "FORBIDDEN", message: "Walk-in rezervasiyasını yalnız restoran əməkdaşı dəyişə bilər.", status: 403 };

      const startsAt = localDateTimeToUtc(input.date, input.startTime, reservation.venue.timeZone);
      const endDate = input.endTime <= input.startTime ? addCalendarDays(input.date, 1) : input.date;
      const endsAt = localDateTimeToUtc(endDate, input.endTime, reservation.venue.timeZone);
      if (!startsAt || !endsAt || startsAt <= new Date() || endsAt <= startsAt) {
        return { ok: false, code: "INVALID_LOCAL_TIME", message: "Vaxt restoranın saat qurşağında mövcud deyil və ya keçmişdədir.", status: 422 };
      }

      const policy = await tx.tableReservationPolicy.findUnique({ where: { venueId: reservation.venueId } });
      const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60_000;
      const minimumDuration = policy?.minimumDurationMinutes ?? 60, maximumDuration = policy?.maximumDurationMinutes ?? 240;
      if (!isTableReservationDurationAllowed(durationMinutes, { minimumDurationMinutes: minimumDuration, maximumDurationMinutes: maximumDuration })) {
        return { ok: false, code: "DURATION_POLICY_VIOLATION", message: `Rezervasiya müddəti ${minimumDuration}-${maximumDuration} dəqiqə aralığında, 30 dəqiqəlik addımlarla olmalıdır.`, status: 422 };
      }
      if (localDateInTimeZone(startsAt, reservation.venue.timeZone) !== input.date) return { ok: false, code: "INVALID_LOCAL_DATE", message: "Tarix restoranın yerli saat qurşağında başlanğıc vaxtına uyğun olmalıdır.", status: 422 };

      const candidateBlockedUntil = new Date(endsAt.getTime() + (policy?.turnoverBufferMinutes ?? 0) * 60_000);
      const dateValue = new Date(input.date + "T00:00:00.000Z"), previousDate = addCalendarDays(input.date, -1);
      const previousDateValue = new Date(previousDate + "T00:00:00.000Z");
      const [specialHours, previousSpecialHours, weeklyHours, previousWeeklyHours] = await Promise.all([
        tx.specialOpeningHour.findUnique({ where: { venueId_date: { venueId: reservation.venueId, date: dateValue } } }),
        tx.specialOpeningHour.findUnique({ where: { venueId_date: { venueId: reservation.venueId, date: previousDateValue } } }),
        tx.openingHour.findUnique({ where: { venueId_weekday: { venueId: reservation.venueId, weekday: dateValue.getUTCDay() } } }),
        tx.openingHour.findUnique({ where: { venueId_weekday: { venueId: reservation.venueId, weekday: previousDateValue.getUTCDay() } } }),
      ]);
      const hours = specialHours ?? weeklyHours, previousHours = previousSpecialHours ?? previousWeeklyHours;
      const currentMatch = Boolean(hours && !hours.isClosed && hours.opensAt && hours.closesAt && isWithinOpeningHours(input.date, startsAt, endsAt, hours.opensAt, hours.closesAt, reservation.venue.timeZone));
      const previousMatch = Boolean(!specialHours && previousHours && !previousHours.isClosed && previousHours.opensAt && previousHours.closesAt && isWithinOpeningHours(input.date, startsAt, endsAt, previousHours.opensAt, previousHours.closesAt, reservation.venue.timeZone, -1));
      if (!currentMatch && !previousMatch) return { ok: false, code: "OUTSIDE_OPENING_HOURS", message: "Yeni vaxt restoranın yerli iş saatlarına uyğun deyil.", status: 422 };

      const table = await tx.restaurantTable.findFirst({
        where: {
          venueId: reservation.venueId, isActive: true, minCapacity: { lte: input.partySize }, capacity: { gte: input.partySize },
          reservations: { none: { id: { not: reservation.id }, status: { in: [...ACTIVE_STATUSES] }, startsAt: { lt: candidateBlockedUntil }, blockedUntil: { gt: startsAt } } },
        },
        orderBy: [{ capacity: "asc" }, { name: "asc" }],
      });
      if (!table) return { ok: false, code: "NO_TABLE_AVAILABLE", message: "Yeni vaxt və qonaq sayı üçün uyğun boş masa yoxdur.", status: 409 };
      const updated = await tx.tableReservation.update({
        where: { id: reservation.id },
        data: { tableId: table.id, reservationDate: dateValue, startsAt: startsAt, endsAt: endsAt, blockedUntil: candidateBlockedUntil, partySize: input.partySize },
        include: { venue: { select: { id: true, name: true, slug: true } }, table: { select: { id: true, name: true, area: true } } },
      });
      await tx.tableReservationAudit.create({ data: {
        reservationId: reservation.id, actorUserId: actor.id, action: "RESERVATION_MODIFIED",
        metadata: {
          previous: { date: reservation.reservationDate.toISOString().slice(0, 10), startsAt: reservation.startsAt.toISOString(), endsAt: reservation.endsAt.toISOString(), partySize: reservation.partySize, tableId: reservation.tableId },
          next: { date: input.date, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), partySize: input.partySize, tableId: table.id },
        },
      } });
      if (reservation.userId) await tx.notification.create({ data: {
        userId: reservation.userId, type: "BOOKING_UPDATE", title: "Rezervasiya yeniləndi",
        body: `${reservation.venue.name} restoranındakı ${reservation.bookingCode} kodlu rezervasiyanızın məlumatları dəyişdirildi.`,
        data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
      } });
      return { ok: true, reservation: updated };
    }, { isolationLevel: "Serializable" });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    if (/table_reservations_no_overlap|23P01|exclusion.*overlap/i.test(message)) return { ok: false, code: "NO_TABLE_AVAILABLE", message: "Bu vaxt üçün masa başqa rezervasiya tərəfindən tutulub. Başqa vaxt seçin.", status: 409 };
    if (/40001|serialization failure|could not serialize/i.test(message)) return { ok: false, code: "RESERVATION_CHANGED", message: "Rezervasiya eyni vaxtda dəyişdirilib. Yeniləyib yenidən cəhd edin.", status: 409 };
    throw cause;
  }
}
