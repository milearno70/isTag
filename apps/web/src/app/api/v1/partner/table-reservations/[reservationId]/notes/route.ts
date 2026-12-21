import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { addPartnerReservationNote, listPartnerReservationNotes } from "@/lib/partnerReservationNotes";

function error(code: string, message: string, status: number) { return NextResponse.json({ code, message, details: [] }, { status }); }
async function getAuthorizedPartnerActor(user: NonNullable<Awaited<ReturnType<typeof getRequestAppUser>>>) {
  if (user.role !== "PARTNER") return { response: error("FORBIDDEN", "Daxili qeydlər yalnız restoran əməkdaşları üçündür.", 403) };
  if (!isPrismaPersistenceEnabled()) return { response: error("PERSISTENCE_DISABLED", "Daxili qeydlər üçün PostgreSQL aktiv olmalıdır.", 503) };
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true, role: true } });
  if (!dbUser || (dbUser.role !== "VENUE_ADMIN" && dbUser.role !== "VENUE_STAFF")) return { response: error("FORBIDDEN", "Restoran əməkdaşı hesabı tələb olunur.", 403) };
  return { actorId: dbUser.id };
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Daxili qeydlər üçün partnyor hesabına daxil olun.", 401);
  const actor = await getAuthorizedPartnerActor(user);
  if ("response" in actor) return actor.response;
  const { reservationId } = await params;
  const result = await listPartnerReservationNotes(reservationId, actor.actorId);
  if (!result.ok) return error(result.code, result.message, result.status);
  return NextResponse.json({ items: result.items });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Daxili qeydlər üçün partnyor hesabına daxil olun.", 401);
  const actor = await getAuthorizedPartnerActor(user);
  if ("response" in actor) return actor.response;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object" || !("body" in body) || typeof body.body !== "string") return error("INVALID_NOTE", "Qeyd mətni tələb olunur.", 422);
  const { reservationId } = await params;
  const result = await addPartnerReservationNote(reservationId, actor.actorId, body.body);
  if (!result.ok) return error(result.code, result.message, result.status);
  return NextResponse.json(result.note, { status: 201 });
}
