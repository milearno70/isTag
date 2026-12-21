import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { countAvailableTables } from "@/lib/tableAvailability";
import { addCalendarDays, isWithinOpeningHours, localDateInTimeZone, localDateTimeToUtc, localDayBounds, openingIntervalMinutes, timeAtOffset } from "@/lib/openingHours";
import { isTableReservationDurationAllowed } from "../../../../../../lib/tableReservationPolicy";
function minutes(value: string) { const p = value.split(":").map(Number); return p[0] * 60 + p[1]; }
export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return NextResponse.json({ code: "PERSISTENCE_DISABLED", message: "Canlı masa mövcudluğu üçün PostgreSQL aktiv olmalıdır.", details: [] }, { status: 503 });
  const { venueId } = await params, search = request.nextUrl.searchParams;
  const date = search.get("date") ?? "", partySize = Number(search.get("partySize") ?? "2"), requestedDuration = search.get("durationMinutes");
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T00:00:00.000Z") : new Date(Number.NaN);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !Number.isInteger(partySize) || partySize < 1 || partySize > 30)
    return NextResponse.json({ code: "VALIDATION_ERROR", message: "Tarix və qonaq sayı düzgün deyil.", details: [] }, { status: 422 });
  const venue = await prisma.venue.findFirst({ where: { id: venueId, status: "APPROVED", category: "RESTAURANT" }, select: { id: true, timeZone: true } });
  if (!venue) return NextResponse.json({ code: "VENUE_NOT_FOUND", message: "Restoran tapılmadı.", details: [] }, { status: 404 });
  if (date < localDateInTimeZone(new Date(), venue.timeZone)) return NextResponse.json({ code: "PAST_DATE", message: "Keçmiş tarix üçün mövcudluq yoxlanıla bilməz.", details: [] }, { status: 422 });
  const policy = await prisma.tableReservationPolicy.findUnique({ where: { venueId } });
  const duration = requestedDuration === null ? (policy?.defaultDurationMinutes ?? 120) : Number(requestedDuration);
  const minDuration = policy?.minimumDurationMinutes ?? 60, maxDuration = policy?.maximumDurationMinutes ?? 240;
  if (!isTableReservationDurationAllowed(duration, { minimumDurationMinutes: minDuration, maximumDurationMinutes: maxDuration }))
    return NextResponse.json({ code: "DURATION_POLICY_VIOLATION", message: "Rezervasiya müddəti siyasətə uyğun deyil.", policy: {
      minimumDurationMinutes: minDuration, maximumDurationMinutes: maxDuration, defaultDurationMinutes: policy?.defaultDurationMinutes ?? 120,
      noShowGraceMinutes: policy?.noShowGraceMinutes ?? 15, customerCancellationCutoffMinutes: policy?.customerCancellationCutoffMinutes ?? 60,
      turnoverBufferMinutes: policy?.turnoverBufferMinutes ?? 0,
    }, details: [] }, { status: 422 });
  const dateValue = new Date(date + "T00:00:00.000Z"), previousDate = addCalendarDays(date, -1);
  const previousDateValue = new Date(previousDate + "T00:00:00.000Z");
  const [special, previousSpecial] = await Promise.all([
    prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: dateValue } } }),
    prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: previousDateValue } } }),
  ]);
  const [weekly, previousWeekly] = await Promise.all([
    prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: dateValue.getUTCDay() } } }),
    prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: previousDateValue.getUTCDay() } } }),
  ]);
  const hours = special ?? weekly, previousHours = previousSpecial ?? previousWeekly;
  const interval = hours && !hours.isClosed && hours.opensAt && hours.closesAt ? openingIntervalMinutes(hours.opensAt, hours.closesAt) : null;
  const previousInterval = previousHours && !previousHours.isClosed && previousHours.opensAt && previousHours.closesAt
    ? openingIntervalMinutes(previousHours.opensAt, previousHours.closesAt) : null;
  const previousTailClose = !special && previousInterval && previousInterval.close > 1440 ? previousInterval.close - 1440 : 0;
  if (!interval && previousTailClose === 0) return NextResponse.json({ date, closed: true, timeZone: venue.timeZone, slots: [] });
  const bounds = localDayBounds(date, venue.timeZone);
  if (!bounds) return NextResponse.json({ code: "INVALID_TIME_ZONE", message: "Restoranın saat qurşağı düzgün deyil.", details: [] }, { status: 500 });
  await prisma.tableReservation.updateMany({ where: { venueId, status: "HELD", expiresAt: { lte: new Date() } }, data: { status: "EXPIRED" } });
  const tables = await prisma.restaurantTable.findMany({
    where: { venueId, isActive: true, minCapacity: { lte: partySize }, capacity: { gte: partySize } },
    select: { id: true, reservations: { where: { status: { in: ["HELD", "CONFIRMED", "SEATED"] }, startsAt: { lt: bounds.end }, blockedUntil: { gt: bounds.start } }, select: { startsAt: true, endsAt: true, blockedUntil: true } } },
  });
  const slots: Array<{ time: string; startsAt: string; availableTables: number; available: boolean }> = [];
  const now = new Date(), seen = new Set<string>();
  const addSlot = (minute: number, opening: { opensAt: string; closesAt: string }, offset: number) => {
    const time = timeAtOffset(minute);
    if (seen.has(time)) return;
    const startsAt = localDateTimeToUtc(date, time, venue.timeZone);
    if (!startsAt || startsAt <= now) return;
    const endsAt = new Date(startsAt.getTime() + duration * 60000);
    if (!isWithinOpeningHours(date, startsAt, endsAt, opening.opensAt, opening.closesAt, venue.timeZone, offset)) return;
    seen.add(time);
    const availableTables = countAvailableTables(tables, startsAt, endsAt, policy?.turnoverBufferMinutes ?? 0);
    slots.push({ time, startsAt: startsAt.toISOString(), availableTables, available: availableTables > 0 });
  };
  if (interval && hours?.opensAt && hours.closesAt) {
    const lastStart = Math.min(interval.close - duration, 1410);
    for (let minute = interval.open; minute <= lastStart; minute += 30) addSlot(minute, { opensAt: hours.opensAt, closesAt: hours.closesAt }, 0);
  }
  if (previousTailClose > 0 && previousHours?.opensAt && previousHours.closesAt) {
    const lastTailStart = previousTailClose - duration;
    for (let minute = 0; minute <= lastTailStart; minute += 30) addSlot(minute, { opensAt: previousHours.opensAt, closesAt: previousHours.closesAt }, -1);
  }
  slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return NextResponse.json({ date, closed: false, timeZone: venue.timeZone, durationMinutes: duration, partySize,
    policy: { minimumDurationMinutes: minDuration, maximumDurationMinutes: maxDuration, defaultDurationMinutes: policy?.defaultDurationMinutes ?? 120,
      noShowGraceMinutes: policy?.noShowGraceMinutes ?? 15, customerCancellationCutoffMinutes: policy?.customerCancellationCutoffMinutes ?? 60,
      turnoverBufferMinutes: policy?.turnoverBufferMinutes ?? 0 }, slots });
}
