import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { decodeReservationCursor, encodeReservationCursor, reservationCursorWhere } from "@/lib/reservationPagination";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

function parseDate(value: string | null) {
  if (!value) return undefined;
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return null;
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
    orderBy: { name: "asc" },
  });
  if (!venues.length) return NextResponse.json({ items: [], venues: [], nextCursor: null, hasMore: false });

  const params = request.nextUrl.searchParams;
  const from = parseDate(params.get("from"));
  const to = parseDate(params.get("to"));
  if (from === null || to === null || (from && to && from > to)) return error("INVALID_DATE_RANGE", "Tarix aralığı YYYY-MM-DD formatında olmalıdır.", 400);
  const status = params.get("status");
  const validStatuses = ["HELD", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "EXPIRED", "NO_SHOW"];
  if (status && !validStatuses.includes(status)) return error("INVALID_STATUS", "Rezervasiya statusu düzgün deyil.", 400);
  const partySizeRaw = params.get("partySize");
  const partySize = partySizeRaw === null ? undefined : Number(partySizeRaw);
  if (partySizeRaw !== null && (!Number.isInteger(partySize) || partySize! < 1 || partySize! > 30)) {
    return error("INVALID_PARTY_SIZE", "Qonaq sayı 1-30 aralığında tam ədəd olmalıdır.", 400);
  }
  const startsAfterRaw = params.get("startsAfter");
  const startsBeforeRaw = params.get("startsBefore");
  const startsAfter = startsAfterRaw ? new Date(startsAfterRaw) : undefined;
  const startsBefore = startsBeforeRaw ? new Date(startsBeforeRaw) : undefined;
  if ((startsAfterRaw && Number.isNaN(startsAfter?.getTime())) || (startsBeforeRaw && Number.isNaN(startsBefore?.getTime())) || (startsAfter && startsBefore && startsAfter > startsBefore)) return error("INVALID_TIME_RANGE", "Başlama vaxtı aralığı düzgün deyil.", 400);
  const venueId = params.get("venueId") || undefined;
  const venueIds = venues.map((venue) => venue.id);
  if (venueId && !venueIds.includes(venueId)) return error("FORBIDDEN", "Bu restoran üzrə rezervasiyalara giriş icazəniz yoxdur.", 403);
  const pageSizeRaw = params.get("pageSize");
  const pageSize = pageSizeRaw === null ? 50 : Number(pageSizeRaw);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return error("INVALID_PAGE_SIZE", "pageSize 1-100 aralığında olmalıdır.", 400);
  const cursor = decodeReservationCursor(params.get("cursor"));
  if (cursor === undefined) return error("INVALID_CURSOR", "Səhifələmə göstəricisi düzgün deyil. Siyahını yenidən yükləyin.", 400);

  const where = {
    venueId: venueId ? { in: [venueId] } : { in: venueIds },
    ...(from || to ? { reservationDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(status ? { status: status as "HELD" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "EXPIRED" | "NO_SHOW" } : {}),
    ...(partySize ? { partySize } : {}),
    ...(startsAfter || startsBefore ? { startsAt: { ...(startsAfter ? { gte: startsAfter } : {}), ...(startsBefore ? { lte: startsBefore } : {}) } } : {}),
    ...(cursor ? { AND: [reservationCursorWhere(cursor, "asc")] } : {}),
  };
  const rows = await prisma.tableReservation.findMany({
    where,
    include: {
      venue: { select: { id: true, name: true, timeZone: true } },
      table: { select: { name: true, area: true } },
      user: { select: { name: true, phone: true } },
    },
    orderBy: [{ reservationDate: "asc" }, { startsAt: "asc" }, { id: "asc" }],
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
  return NextResponse.json({ items, venues, nextCursor, hasMore, pageSize });
}
