import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { countAvailableTables } from "@/lib/tableAvailability";
import { localDateInTimeZone, localDateTimeToUtc, localDayBounds, openingIntervalMinutes, timeAtOffset } from "@/lib/openingHours";
import { isTableReservationDurationAllowed } from "../../../../../../lib/tableReservationPolicy";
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
  const dateValue = new Date(date + "T00:00:00.000Z");
  const special = await prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: dateValue } } });
  const hours = special ?? await prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: dateValue.getUTCDay() } } });
  if (!hours || hours.isClosed || !hours.opensAt || !hours.closesAt) return NextResponse.json({ date, closed: true, timeZone: venue.timeZone, slots: [] });
  const interval = openingIntervalMinutes(hours.opensAt, hours.closesAt), bounds = localDayBounds(date, venue.timeZone);
  if (!interval || !bounds) return NextResponse.json({ code: "INVALID_OPENING_HOURS", message: "İş saatları və ya saat qurşağı düzgün deyil.", details: [] }, { status: 500 });
  await prisma.tableReservation.updateMany({ where: { venueId, status: "HELD", expiresAt: { lte: new Date() } }, data: { status: "EXPIRED" } });
  const tables = await prisma.restaurantTable.findMany({
    where: { venueId, isActive: true, minCapacity: { lte: partySize }, capacity: { gte: partySize } },
    select: { id: true, reservations: { where: { status: { in: ["HELD", "CONFIRMED", "SEATED"] }, startsAt: { lt: bounds.end }, blockedUntil: { gt: bounds.start } }, select: { startsAt: true, endsAt: true, blockedUntil: true } } },
  });
  const slots: Array<{ time: string; startsAt: string; availableTables: number; available: boolean }> = [];
  // The selected date is the local date on which a reservation starts; close may be next day.
  const lastStart = Math.min(interval.close - duration, 1410);
  for (let minute = interval.open; minute <= lastStart; minute += 30) {
    const time = timeAtOffset(minute), startsAt = localDateTimeToUtc(date, time, venue.timeZone);
    if (!startsAt || startsAt <= new Date()) continue;
    const endsAt = new Date(startsAt.getTime() + duration * 60000);
    const availableTables = countAvailableTables(tables, startsAt, endsAt, policy?.turnoverBufferMinutes ?? 0);
    slots.push({ time, startsAt: startsAt.toISOString(), availableTables, available: availableTables > 0 });
  }
  return NextResponse.json({ date, closed: false, timeZone: venue.timeZone, durationMinutes: duration, partySize,
    policy: { minimumDurationMinutes: minDuration, maximumDurationMinutes: maxDuration, defaultDurationMinutes: policy?.defaultDurationMinutes ?? 120,
      noShowGraceMinutes: policy?.noShowGraceMinutes ?? 15, customerCancellationCutoffMinutes: policy?.customerCancellationCutoffMinutes ?? 60,
      turnoverBufferMinutes: policy?.turnoverBufferMinutes ?? 0 }, slots });
}
