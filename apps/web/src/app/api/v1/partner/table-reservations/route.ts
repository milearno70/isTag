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
  const params = request.nextUrl.searchParams;
  const status = params.get("status");
  const validStatuses = ["HELD", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "EXPIRED", "NO_SHOW"];
  if (status && !validStatuses.includes(status)) return error("INVALID_STATUS", "Rezervasiya statusu düzgün deyil.", 400);
  const limitValue = Number(params.get("limit") ?? "50");
  if (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 100) return error("INVALID_LIMIT", "Səhifə ölçüsü 1-100 aralığında olmalıdır.", 400);
  const cursor = params.get("cursor");
  if (cursor && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cursor)) return error("INVALID_CURSOR", "Səhifə göstəricisi düzgün deyil.", 400);
  if (cursor) {
    const cursorReservation = await prisma.tableReservation.findFirst({ where: { id: cursor, venueId: { in: venues.map((venue) => venue.id) } }, select: { id: true } });
    if (!cursorReservation) return error("INVALID_CURSOR", "Səhifə göstəricisi bu restoranlara aid deyil.", 400);
  }
  const startsAfterRaw = params.get("startsAfter");
  const startsBeforeRaw = params.get("startsBefore");
  const startsAfter = startsAfterRaw ? new Date(startsAfterRaw) : undefined;
  const startsBefore = startsBeforeRaw ? new Date(startsBeforeRaw) : undefined;
  if ((startsAfterRaw && (!startsAfter || Number.isNaN(startsAfter.getTime()))) ||
      (startsBeforeRaw && (!startsBefore || Number.isNaN(startsBefore.getTime()))) ||
      (startsAfter && startsBefore && startsAfter > startsBefore)) {
    return error("INVALID_TIME_RANGE", "Saat aralığı ISO tarix formatında olmalıdır.", 400);
  }
  const partySizeMin = params.has("partySizeMin") ? Number(params.get("partySizeMin")) : undefined;
  const partySizeMax = params.has("partySizeMax") ? Number(params.get("partySizeMax")) : undefined;
  if ((partySizeMin !== undefined && (!Number.isInteger(partySizeMin) || partySizeMin < 1 || partySizeMin > 30)) ||
      (partySizeMax !== undefined && (!Number.isInteger(partySizeMax) || partySizeMax < 1 || partySizeMax > 30)) ||
      (partySizeMin !== undefined && partySizeMax !== undefined && partySizeMin > partySizeMax)) {
    return error("INVALID_PARTY_SIZE", "Qonaq sayı filtri 1-30 aralığında olmalıdır.", 400);
  }
  const fetched = await prisma.tableReservation.findMany({
    where: {
      venueId: { in: venues.map((venue) => venue.id) },
      ...(from || to ? { reservationDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(status ? { status: status as "HELD" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "EXPIRED" | "NO_SHOW" } : {}),
      ...(startsAfter || startsBefore ? { startsAt: { ...(startsAfter ? { gte: startsAfter } : {}), ...(startsBefore ? { lte: startsBefore } : {}) } } : {}),
      ...(partySizeMin !== undefined || partySizeMax !== undefined ? { partySize: { ...(partySizeMin !== undefined ? { gte: partySizeMin } : {}), ...(partySizeMax !== undefined ? { lte: partySizeMax } : {}) } } : {}),
    },
    include: {
      venue: { select: { id: true, name: true, timeZone: true } },
      table: { select: { name: true, area: true } },
      user: { select: { name: true, phone: true } },
    },
    orderBy: [{ reservationDate: "asc" }, { startsAt: "asc" }, { id: "asc" }],
    take: limitValue + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = fetched.length > limitValue;
  const items = hasMore ? fetched.slice(0, limitValue) : fetched;
  return NextResponse.json({ items, nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null, venues });

}
