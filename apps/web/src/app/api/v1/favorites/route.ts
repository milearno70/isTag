import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function resolveUser(phone: string) {
  return prisma.user.findUnique({ where: { phone }, select: { id: true } });
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Favoritləri görmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Favoritlər üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await resolveUser(user.phone);
  if (!dbUser) return NextResponse.json({ items: [] });
  const items = await prisma.favorite.findMany({
    where: { userId: dbUser.id },
    include: { venue: { select: { id: true, slug: true, name: true, category: true, district: true, address: true, coverUrl: true, coverImageStatus: true, ratingAverage: true, reviewCount: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ items: items.map(({ venue, ...favorite }) => ({
    ...favorite,
    venue: { ...venue, coverUrl: venue.coverImageStatus === "APPROVED" ? venue.coverUrl : null, coverImageStatus: undefined },
  })) });
}

export async function POST(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Favoritə əlavə etmək üçün daxil olun.", 401);
  if (user.role !== "CUSTOMER") return error("FORBIDDEN", "Bu əməliyyat yalnız müştərilər üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Favoritlər üçün PostgreSQL aktiv olmalıdır.", 503);
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const venueId = body && typeof body === "object" && "venueId" in body && typeof body.venueId === "string" ? body.venueId : "";
  if (!venueId) return error("VALIDATION_ERROR", "venueId tələb olunur.", 422);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);
  const venue = await prisma.venue.findFirst({ where: { id: venueId, status: "APPROVED" }, select: { id: true } });
  if (!venue) return error("VENUE_NOT_FOUND", "Təsdiqlənmiş məkan tapılmadı.", 404);
  const favorite = await prisma.favorite.upsert({
    where: { userId_venueId: { userId: dbUser.id, venueId } },
    create: { userId: dbUser.id, venueId },
    update: {},
  });
  return NextResponse.json(favorite, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Favoritdən silmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Favoritlər üçün PostgreSQL aktiv olmalıdır.", 503);
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const venueId = body && typeof body === "object" && "venueId" in body && typeof body.venueId === "string" ? body.venueId : "";
  if (!venueId) return error("VALIDATION_ERROR", "venueId tələb olunur.", 422);
  const dbUser = await resolveUser(user.phone);
  if (!dbUser) return NextResponse.json({ removed: false });
  const result = await prisma.favorite.deleteMany({ where: { userId: dbUser.id, venueId } });
  return NextResponse.json({ removed: result.count > 0 });
}
