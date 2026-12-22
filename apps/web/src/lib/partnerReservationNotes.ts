import { prisma } from "@/lib/prisma";

type Failure = { ok: false; code: string; message: string; status: number };
type Success<T> = { ok: true; value: T };
type AccessResult = Failure | Success<{ id: string }>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authorizeReservation(db: typeof prisma, reservationId: string, actorUserId: string): Promise<AccessResult> {
  if (!UUID_RE.test(reservationId)) return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
  const reservation = await db.tableReservation.findUnique({
    where: { id: reservationId },
    select: { id: true, venue: { select: { ownerId: true, staff: { select: { id: true } } } } },
  });
  if (!reservation) return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
  const authorized = reservation.venue.ownerId === actorUserId || reservation.venue.staff.some((member) => member.id === actorUserId);
  if (!authorized) return { ok: false, code: "FORBIDDEN", message: "Bu rezervasiyanın daxili qeydlərinə giriş icazəniz yoxdur.", status: 403 };
  return { ok: true, value: { id: reservation.id } };
}

export async function listPartnerReservationNotes(reservationId: string, actorUserId: string) {
  const access = await authorizeReservation(prisma, reservationId, actorUserId);
  if (!access.ok) return access;
  const items = await prisma.tableReservationInternalNote.findMany({
    where: { reservationId: access.value.id },
    include: { author: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return { ok: true as const, items };
}

export async function addPartnerReservationNote(reservationId: string, actorUserId: string, rawBody: string) {
  const body = rawBody.trim();
  if (!body || body.length > 2000 || /\u0000/.test(body)) {
    return { ok: false as const, code: "INVALID_NOTE", message: "Daxili qeyd 1-2000 simvol aralığında olmalıdır.", status: 422 };
  }
  if (!UUID_RE.test(reservationId)) return { ok: false as const, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM table_reservations WHERE id = ${reservationId}::uuid FOR UPDATE`;
    if (!locked.length) return { ok: false as const, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
    const reservation = await tx.tableReservation.findUnique({
      where: { id: reservationId },
      select: { id: true, venue: { select: { ownerId: true, staff: { select: { id: true } } } } },
    });
    if (!reservation) return { ok: false as const, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
    const authorized = reservation.venue.ownerId === actorUserId || reservation.venue.staff.some((member) => member.id === actorUserId);
    if (!authorized) return { ok: false as const, code: "FORBIDDEN", message: "Bu rezervasiyanın daxili qeydlərinə giriş icazəniz yoxdur.", status: 403 };
    const note = await tx.tableReservationInternalNote.create({
      data: { reservationId, authorUserId: actorUserId, body },
      include: { author: { select: { id: true, name: true } } },
    });
    await tx.tableReservationAudit.create({
      data: { reservationId, actorUserId, action: "INTERNAL_NOTE_ADDED", metadata: { noteId: note.id } },
    });
    return { ok: true as const, note };
  }, { isolationLevel: "Serializable" });
}
