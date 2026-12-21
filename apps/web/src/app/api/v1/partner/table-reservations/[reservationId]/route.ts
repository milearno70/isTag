import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { modifyTableReservation } from "@/lib/modifyTableReservation";
function error(code: string, message: string, status: number) { return NextResponse.json({ code, message, details: [] }, { status }); }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Rezervasiyanı dəyişmək üçün partnyor hesabına daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Bu əməliyyat yalnız restoran əməkdaşları üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Rezervasiya dəyişdirilməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true, role: true } });
  if (!dbUser || (dbUser.role !== "VENUE_ADMIN" && dbUser.role !== "VENUE_STAFF")) return error("FORBIDDEN", "Restoran əməkdaşı hesabı tələb olunur.", 403);
  let body: unknown; try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Rezervasiya məlumatları tələb olunur.", 422);
  const value = body as Record<string, unknown>;
  if (typeof value.date !== "string" || typeof value.startsAt !== "string" || typeof value.endsAt !== "string" || typeof value.partySize !== "number") return error("VALIDATION_ERROR", "Tarix, başlanğıc/bitmə vaxtı və qonaq sayı tələb olunur.", 422);
  const { reservationId } = await params;
  const result = await modifyTableReservation(reservationId, { id: dbUser.id, role: "PARTNER" }, { date: value.date, startsAt: new Date(value.startsAt), endsAt: new Date(value.endsAt), partySize: value.partySize });
  if (!result.ok) return error(result.code, result.message, result.status);
  return NextResponse.json(result.reservation);
}