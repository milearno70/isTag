import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

function parseDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Partnyor rezervasiyalarını görmək üçün daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Bu məlumat yalnız partnyor üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Rezervasiya idarəetməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404);
  const venues = await prisma.venue.findMany({
    where: { category: "RESTAURANT", OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] },
    select: { id: true, name: true, timeZone: true },
  });
  if (!venues.length) return NextResponse.json({ items: [], venues: [] });
  const from = parseDate(request.nextUrl.searchParams.get("from"));
  const to = parseDate(request.nextUrl.searchParams.get("to"));
  if (from === null || to === null || (from && to && from > to)) return error("INVALID_DATE_RANGE", "Tarix aralığı YYYY-MM-DD formatında olmalıdır.", 400);
  const status = request.nextUrl.searchParams.get("status");
  const validStatuses = ["HELD", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "EXPIRED", "NO_SHOW"];
  if (status && !validStatuses.includes(status)) return error("INVALID_STATUS", "Rezervasiya statusu düzgün deyil.", 400);
  const items = await prisma.tableReservation.findMany({
    where: {
      venueId: { in: venues.map((venue) => venue.id) },
      ...(from || to ? { reservationDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(status ? { status: status as "HELD" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "EXPIRED" | "NO_SHOW" } : {}),
    },
    include: {
      venue: { select: { id: true, name: true, timeZone: true } },
      table: { select: { name: true, area: true } },
      user: { select: { name: true, phone: true } },
    },
    orderBy: [{ reservationDate: "asc" }, { startsAt: "asc" }],
    take: 100,
  });
  return NextResponse.json({ items, venues });
}
