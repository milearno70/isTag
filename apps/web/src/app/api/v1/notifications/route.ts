import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Bildirişləri görmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Bildirişlər üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return NextResponse.json({ items: [], unreadCount: 0 });
  const unreadOnly = request.nextUrl.searchParams.get("unread") === "true";
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: dbUser.id, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.notification.count({ where: { userId: dbUser.id, readAt: null } }),
  ]);
  return NextResponse.json({ items, unreadCount });
}

export async function PATCH(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Bildirişləri yeniləmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Bildirişlər üçün PostgreSQL aktiv olmalıdır.", 503);
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Bildiriş ID-si və ya markAllRead tələb olunur.", 422);
  const data = body as Record<string, unknown>;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);
  const readAt = new Date();
  if (data.markAllRead === true) {
    const result = await prisma.notification.updateMany({ where: { userId: dbUser.id, readAt: null }, data: { readAt } });
    return NextResponse.json({ updated: result.count });
  }
  if (typeof data.id !== "string") return error("VALIDATION_ERROR", "Bildiriş ID-si tələb olunur.", 422);
  const result = await prisma.notification.updateMany({
    where: { id: data.id, userId: dbUser.id, readAt: null },
    data: { readAt },
  });
  if (!result.count) return error("NOT_FOUND", "Bildiriş tapılmadı və ya artıq oxunub.", 404);
  return NextResponse.json({ updated: true, readAt: readAt.toISOString() });
}
