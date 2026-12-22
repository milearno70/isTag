import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { deriveRepeatCustomerMetrics, deriveTableReservationMetrics, selectPeakReservationHour } from "@/lib/partnerAnalyticsMetrics";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

function parseDate(value: string | null): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? undefined : date;
}

function emptyTotals() {
  return {
    bookings: 0,
    tableReservations: 0,
    grossRevenue: "0.00",
    reviews: 0,
    terminalTableReservations: 0,
    cancelledTableReservations: 0,
    noShowTableReservations: 0,
    cancellationRate: null,
    noShowRate: null,
    waitlistAccepted: 0,
    waitlistOffered: 0,
    waitlistWaiting: 0,
  };
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Partnyor analitikasına baxmaq üçün daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Bu hesabat yalnız partnyor hesabları üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Analitika üçün PostgreSQL aktiv olmalıdır.", 503);

  const from = parseDate(request.nextUrl.searchParams.get("from"));
  const to = parseDate(request.nextUrl.searchParams.get("to"));
  if ((request.nextUrl.searchParams.has("from") && !from) || (request.nextUrl.searchParams.has("to") && !to)) {
    return error("INVALID_DATE_RANGE", "Tarixlər YYYY-MM-DD formatında olmalıdır.", 400);
  }
  if (from && to && from > to) return error("INVALID_DATE_RANGE", "Başlanğıc tarixi bitmə tarixindən sonra ola bilməz.", 400);

  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404);
  const venues = await prisma.venue.findMany({
    where: { OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] },
    select: { id: true, name: true, status: true, ratingAverage: true, reviewCount: true, commissionRate: true },
    orderBy: { name: "asc" },
  });
  const range = { from: from?.toISOString().slice(0, 10) ?? null, to: to?.toISOString().slice(0, 10) ?? null };
  if (!venues.length) return NextResponse.json({ range, venues: [], totals: emptyTotals() });

  const ids = venues.map((venue) => venue.id);
  const bookingDateFilter = from || to ? { eventDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};
  const tableDateFilter = from || to ? { reservationDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};
  const reviewDateFilter = from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: new Date(to.getTime() + 86400000 - 1) } : {}) } } : {};
  const paidDateFilter = from || to ? { paidAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: new Date(to.getTime() + 86400000 - 1) } : {}) } } : {};

  const [bookings, reservationStatuses, repeatCustomerGroups, waitlistStatuses, payments, reviews, peakTimeRows] = await Promise.all([
    prisma.booking.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, status: { in: ["CONFIRMED", "COMPLETED"] }, ...bookingDateFilter },
      _count: { _all: true },
    }),
    prisma.tableReservation.groupBy({
      by: ["venueId", "status"],
      where: { venueId: { in: ids }, ...tableDateFilter },
      _count: { _all: true },
    }),
    prisma.tableReservation.groupBy({
      by: ["venueId", "userId"],
      where: { venueId: { in: ids }, userId: { not: null }, status: "COMPLETED", ...tableDateFilter },
      _count: { _all: true },
    }),
    prisma.waitlistEntry.groupBy({
      by: ["venueId", "status"],
      where: { venueId: { in: ids }, ...tableDateFilter },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, status: "SUCCEEDED", ...paidDateFilter },
      _sum: { grossAmount: true },
    }),
    prisma.review.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, ...reviewDateFilter },
      _count: { _all: true },
      _avg: { overallScore: true },
    }),
    prisma.$queryRaw<Array<{ venueId: string; hour: number; count: number }>>(Prisma.sql`
      SELECT
        tr."venue_id" AS "venueId",
        EXTRACT(HOUR FROM (tr."starts_at" AT TIME ZONE COALESCE(v."time_zone", 'Asia/Baku')))::int AS "hour",
        COUNT(*)::int AS "count"
      FROM "table_reservations" tr
      INNER JOIN "venues" v ON v."id" = tr."venue_id"
      WHERE tr."venue_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND tr."status" IN ('CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')
        ${from ? Prisma.sql`AND tr."reservation_date" >= ${from}::date` : Prisma.empty}
        ${to ? Prisma.sql`AND tr."reservation_date" <= ${to}::date` : Prisma.empty}
      GROUP BY tr."venue_id", EXTRACT(HOUR FROM (tr."starts_at" AT TIME ZONE COALESCE(v."time_zone", 'Asia/Baku')))
      ORDER BY tr."venue_id" ASC, COUNT(*) DESC, "hour" ASC
    `),
  ]);

  const countMap = (rows: Array<{ venueId: string; _count: { _all: number } }>) =>
    new Map(rows.map((row) => [row.venueId, row._count._all]));
  const bookingCounts = countMap(bookings);
  const reservationStatusMap = new Map<string, Record<string, number>>();
  for (const row of reservationStatuses) {
    const counts = reservationStatusMap.get(row.venueId) ?? {};
    counts[row.status] = row._count._all;
    reservationStatusMap.set(row.venueId, counts);
  }
  const waitlistStatusMap = new Map<string, Record<string, number>>();
  for (const row of waitlistStatuses) {
    const counts = waitlistStatusMap.get(row.venueId) ?? {};
    counts[row.status] = row._count._all;
    waitlistStatusMap.set(row.venueId, counts);
  }
  const repeatGroupsByVenue = new Map<string, Array<{ userId: string | null; completedCount: number }>>();
  for (const group of repeatCustomerGroups) {
    const groups = repeatGroupsByVenue.get(group.venueId) ?? [];
    groups.push({ userId: group.userId, completedCount: group._count._all });
    repeatGroupsByVenue.set(group.venueId, groups);
  }

  const paymentMap = new Map(payments.map((row) => [row.venueId, Number(row._sum.grossAmount ?? 0)]));
  const reviewMap = new Map(reviews.map((row) => [row.venueId, { count: row._count._all, average: row._avg.overallScore }]));
  const peakRowsByVenue = new Map<string, Array<{ hour: number; count: number }>>();
  for (const row of peakTimeRows) {
    const rows = peakRowsByVenue.get(row.venueId) ?? [];
    rows.push({ hour: row.hour, count: row.count });
    peakRowsByVenue.set(row.venueId, rows);
  }
  const items = venues.map((venue) => {
    const reservationCounts = reservationStatusMap.get(venue.id) ?? {};
    const waitlistCounts = waitlistStatusMap.get(venue.id) ?? {};
    const repeatCounts = deriveRepeatCustomerMetrics(repeatGroupsByVenue.get(venue.id) ?? []);
    const reservationMetrics = deriveTableReservationMetrics(reservationCounts);
    const completed = reservationCounts.COMPLETED ?? 0;
    const cancelled = reservationCounts.CANCELLED ?? 0;
    const noShow = reservationCounts.NO_SHOW ?? 0;
    const tableReservationCount = reservationMetrics.operationalTableReservations;
    const terminal = reservationMetrics.terminalTableReservations;
    const peakTime = selectPeakReservationHour(peakRowsByVenue.get(venue.id) ?? []);

    return {
      venueId: venue.id,
      venueName: venue.name,
      status: venue.status,
      ratingAverage: Number(venue.ratingAverage),
      reviewCount: venue.reviewCount,
      commissionRate: Number(venue.commissionRate),
      eventBookings: bookingCounts.get(venue.id) ?? 0,
      tableReservations: tableReservationCount,
      grossPaidAZN: (paymentMap.get(venue.id) ?? 0).toFixed(2),
      periodReviewCount: reviewMap.get(venue.id)?.count ?? 0,
      periodAverageReview: reviewMap.get(venue.id)?.average ?? null,
      tableReservationStatuses: {
        held: reservationCounts.HELD ?? 0,
        confirmed: reservationCounts.CONFIRMED ?? 0,
        seated: reservationCounts.SEATED ?? 0,
        completed,
        cancelled,
        expired: reservationCounts.EXPIRED ?? 0,
        noShow,
      },
      terminalTableReservations: terminal,
      cancellationRate: reservationMetrics.cancellationRate,
      noShowRate: reservationMetrics.noShowRate,
      peakReservationHour: peakTime?.hour ?? null,
      peakReservationCount: peakTime?.count ?? 0,
      identifiedCompletedCustomers: repeatCounts.identifiedCompletedCustomers,
      repeatCustomers: repeatCounts.repeatCustomers,
      repeatCustomerRate: repeatCounts.repeatCustomerRate,
      waitlistStatuses: {
        waiting: waitlistCounts.WAITING ?? 0,
        offered: waitlistCounts.OFFERED ?? 0,
        accepted: waitlistCounts.ACCEPTED ?? 0,
        expired: waitlistCounts.EXPIRED ?? 0,
        cancelled: waitlistCounts.CANCELLED ?? 0,
      },
    };
  });

  const operationalTotal = items.reduce((sum, item) => sum + item.tableReservations, 0);
  const terminalTotal = items.reduce((sum, item) => sum + item.terminalTableReservations, 0);
  const cancelledTotal = items.reduce((sum, item) => sum + item.tableReservationStatuses.cancelled, 0);
  const noShowTotal = items.reduce((sum, item) => sum + item.tableReservationStatuses.noShow, 0);
  return NextResponse.json({
    range,
    venues: items,
    totals: {
      bookings: items.reduce((sum, item) => sum + item.eventBookings, 0),
      tableReservations: items.reduce((sum, item) => sum + item.tableReservations, 0),
      grossRevenue: items.reduce((sum, item) => sum + Number(item.grossPaidAZN), 0).toFixed(2),
      reviews: items.reduce((sum, item) => sum + item.periodReviewCount, 0),
      terminalTableReservations: terminalTotal,
      cancelledTableReservations: cancelledTotal,
      noShowTableReservations: noShowTotal,
      cancellationRate: operationalTotal ? cancelledTotal / operationalTotal : null,
      noShowRate: operationalTotal ? noShowTotal / operationalTotal : null,
      waitlistAccepted: items.reduce((sum, item) => sum + item.waitlistStatuses.accepted, 0),
      waitlistOffered: items.reduce((sum, item) => sum + item.waitlistStatuses.offered, 0),
      waitlistWaiting: items.reduce((sum, item) => sum + item.waitlistStatuses.waiting, 0),
    },
  });
}
