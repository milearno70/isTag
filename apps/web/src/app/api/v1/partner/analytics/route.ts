import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

function parseDate(value: string | null): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? undefined : date;
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Partnyor analitikasına baxmaq üçün daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Bu hesabat yalnız partnyor hesabları üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Analitika üçün PostgreSQL aktiv olmalıdır.", 503);

  const from = parseDate(request.nextUrl.searchParams.get("from"));
  const to = parseDate(request.nextUrl.searchParams.get("to"));
  if (request.nextUrl.searchParams.has("from") && !from || request.nextUrl.searchParams.has("to") && !to) {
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
  if (!venues.length) return NextResponse.json({ range: { from: from?.toISOString().slice(0, 10) ?? null, to: to?.toISOString().slice(0, 10) ?? null }, venues: [], totals: { bookings: 0, tableReservations: 0, grossRevenue: "0.00", reviews: 0 } });

  const ids = venues.map((venue) => venue.id);
  const bookingDateFilter = from || to ? { eventDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};
  const tableDateFilter = from || to ? { reservationDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};
  const reviewDateFilter = from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: new Date(to.getTime() + 86400000 - 1) } : {}) } } : {};

  const [bookings, tableReservations, payments, reviews] = await Promise.all([
    prisma.booking.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, status: { in: ["CONFIRMED", "COMPLETED"] }, ...bookingDateFilter },
      _count: { _all: true },
    }),
    prisma.tableReservation.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, status: { in: ["CONFIRMED", "SEATED", "COMPLETED", "NO_SHOW"] }, ...tableDateFilter },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, status: "SUCCEEDED", ...(from || to ? { paidAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: new Date(to.getTime() + 86400000 - 1) } : {}) } } : {}) },
      _sum: { grossAmount: true },
    }),
    prisma.review.groupBy({
      by: ["venueId"],
      where: { venueId: { in: ids }, ...reviewDateFilter },
      _count: { _all: true },
      _avg: { overallScore: true },
    }),
  ]);

  const countMap = (rows: Array<{ venueId: string; _count: { _all: number } }>) => new Map(rows.map((row) => [row.venueId, row._count._all]));
  const bookingCounts = countMap(bookings);
  const tableCounts = countMap(tableReservations);
  const paymentMap = new Map(payments.map((row) => [row.venueId, Number(row._sum.grossAmount ?? 0)]));
  const reviewMap = new Map(reviews.map((row) => [row.venueId, { count: row._count._all, average: row._avg.overallScore }]));
  const items = venues.map((venue) => ({
    venueId: venue.id,
    venueName: venue.name,
    status: venue.status,
    ratingAverage: Number(venue.ratingAverage),
    reviewCount: venue.reviewCount,
    commissionRate: Number(venue.commissionRate),
    eventBookings: bookingCounts.get(venue.id) ?? 0,
    tableReservations: tableCounts.get(venue.id) ?? 0,
    grossPaidAZN: (paymentMap.get(venue.id) ?? 0).toFixed(2),
    periodReviewCount: reviewMap.get(venue.id)?.count ?? 0,
    periodAverageReview: reviewMap.get(venue.id)?.average ?? null,
  }));
  return NextResponse.json({
    range: { from: from?.toISOString().slice(0, 10) ?? null, to: to?.toISOString().slice(0, 10) ?? null },
    venues: items,
    totals: {
      bookings: items.reduce((sum, item) => sum + item.eventBookings, 0),
      tableReservations: items.reduce((sum, item) => sum + item.tableReservations, 0),
      grossRevenue: items.reduce((sum, item) => sum + Number(item.grossPaidAZN), 0).toFixed(2),
      reviews: items.reduce((sum, item) => sum + item.periodReviewCount, 0),
    },
  });
}
