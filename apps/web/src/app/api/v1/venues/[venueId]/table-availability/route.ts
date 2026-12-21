import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { countAvailableTables } from "@/lib/tableAvailability";
import { isTableReservationDurationAllowed } from "../../../../../../lib/tableReservationPolicy";

function localDateInBaku(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function toTime(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return NextResponse.json({ code: "PERSISTENCE_DISABLED", message: "Canlı masa mövcudluğu üçün PostgreSQL aktiv olmalıdır.", details: [] }, { status: 503 });
  const { venueId } = await params;
  const search = request.nextUrl.searchParams;
  const date = search.get("date") ?? "";
  const partySize = Number(search.get("partySize") ?? "2");
  const requestedDuration = search.get("durationMinutes");
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : new Date(Number.NaN);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date ||
      !Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
    return NextResponse.json({ code: "VALIDATION_ERROR", message: "Tarix və qonaq sayı düzgün deyil.", details: [] }, { status: 422 });
  }
  const today = localDateInBaku(new Date());
  if (date < today) return NextResponse.json({ code: "PAST_DATE", message: "Keçmiş tarix üçün mövcudluq yoxlanıla bilməz.", details: [] }, { status: 422 });
  const venue = await prisma.venue.findFirst({ where: { id: venueId, status: "APPROVED", category: "RESTAURANT" }, select: { id: true } });
  if (!venue) return NextResponse.json({ code: "VENUE_NOT_FOUND", message: "Restoran tapılmadı.", details: [] }, { status: 404 });
  const tablePolicy = await prisma.tableReservationPolicy.findUnique({ where: { venueId } });
  const duration = requestedDuration === null
    ? (tablePolicy?.defaultDurationMinutes ?? 120)
    : Number(requestedDuration);
  const minimumDuration = tablePolicy?.minimumDurationMinutes ?? 60;
  const maximumDuration = tablePolicy?.maximumDurationMinutes ?? 240;
  if (!isTableReservationDurationAllowed(duration, {
    minimumDurationMinutes: minimumDuration,
    maximumDurationMinutes: maximumDuration,
  })) {
    return NextResponse.json({
      code: "DURATION_POLICY_VIOLATION",
      message: `Bu restoran üçün müddət ${minimumDuration}-${maximumDuration} dəqiqə aralığında, 30 dəqiqəlik addımlarla olmalıdır.`,
      policy: {
        minimumDurationMinutes: minimumDuration,
        maximumDurationMinutes: maximumDuration,
        defaultDurationMinutes: tablePolicy?.defaultDurationMinutes ?? 120,
        noShowGraceMinutes: tablePolicy?.noShowGraceMinutes ?? 15,
        customerCancellationCutoffMinutes: tablePolicy?.customerCancellationCutoffMinutes ?? 60,
        turnoverBufferMinutes: tablePolicy?.turnoverBufferMinutes ?? 0,
      },
      details: [],
    }, { status: 422 });
  }

  const dateValue = new Date(`${date}T00:00:00.000Z`);
  const special = await prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: dateValue } } });
  const weekday = dateValue.getUTCDay();
  const hours = special ?? await prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday } } });
  if (!hours || hours.isClosed || !hours.opensAt || !hours.closesAt) {
    return NextResponse.json({ date, closed: true, message: "Restoran bağlıdır və ya iş saatları təyin edilməyib.", slots: [] });
  }

  const now = new Date();
  await prisma.tableReservation.updateMany({
    where: { venueId, status: "HELD", expiresAt: { lte: now } },
    data: { status: "EXPIRED" },
  });

  // Fetch eligible tables and all reservations intersecting the requested Baku day
  // once. Slot counts are then calculated in memory instead of issuing one COUNT
  // query for every 30-minute slot.
  const dayStart = new Date(`${date}T00:00:00+04:00`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const eligibleTables = await prisma.restaurantTable.findMany({
    where: {
      venueId,
      isActive: true,
      minCapacity: { lte: partySize },
      capacity: { gte: partySize },
    },
    select: {
      id: true,
      reservations: {
        where: {
          status: { in: ["HELD", "CONFIRMED", "SEATED"] },
          startsAt: { lt: dayEnd },
          blockedUntil: { gt: dayStart },
        },
        select: { startsAt: true, endsAt: true, blockedUntil: true },
      },
    },
  });

  const startMinutes = timeToMinutes(hours.opensAt);
  const closeMinutes = timeToMinutes(hours.closesAt);
  const slots: Array<{ time: string; availableTables: number; available: boolean }> = [];
  for (let minute = startMinutes; minute + duration <= closeMinutes; minute += 30) {
    const time = toTime(minute);
    const startsAt = new Date(`${date}T${time}:00+04:00`);
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    if (startsAt <= now) continue;
    const availableTables = countAvailableTables(eligibleTables, startsAt, endsAt, tablePolicy?.turnoverBufferMinutes ?? 0);
    slots.push({ time, availableTables, available: availableTables > 0 });
  }
  return NextResponse.json({
    date,
    closed: false,
    durationMinutes: duration,
    partySize,
    policy: {
      minimumDurationMinutes: minimumDuration,
      maximumDurationMinutes: maximumDuration,
      defaultDurationMinutes: tablePolicy?.defaultDurationMinutes ?? 120,
      noShowGraceMinutes: tablePolicy?.noShowGraceMinutes ?? 15,
      customerCancellationCutoffMinutes: tablePolicy?.customerCancellationCutoffMinutes ?? 60,
      turnoverBufferMinutes: tablePolicy?.turnoverBufferMinutes ?? 0,
    },
    slots,
  });
}
