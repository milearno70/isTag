import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { transitionPartnerReservation } from "@/lib/transitionPartnerReservation";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Rezervasiya statusunu dəyişmək üçün daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Bu əməliyyat yalnız restoran əməkdaşları üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Rezervasiya statusu üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true, role: true } });
  if (!dbUser || (dbUser.role !== "VENUE_ADMIN" && dbUser.role !== "VENUE_STAFF")) return error("FORBIDDEN", "Restoran əməkdaşı hesabı tələb olunur.", 403);
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const action = body && typeof body === "object" && "action" in body ? body.action : null;
  if (action !== "SEAT" && action !== "COMPLETE") return error("INVALID_ACTION", "Əməliyyat SEAT və ya COMPLETE olmalıdır.", 422);
  const { reservationId } = await params;
  const result = await transitionPartnerReservation(reservationId, dbUser.id, action);
  if (!result.ok) return error(result.code, result.message, result.status);
  return NextResponse.json(result.reservation);
}
