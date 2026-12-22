import { prisma } from "@/lib/prisma";

export type PartnerReservationAction = "SEAT" | "COMPLETE";
type Result =
  | { ok: true; reservation: unknown }
  | { ok: false; code: string; message: string; status: number };

export async function transitionPartnerReservation(reservationId: string, actorUserId: string, action: PartnerReservationAction): Promise<Result> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reservationId)) {
    return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
  }
  const transition = action === "SEAT"
    ? { from: "CONFIRMED" as const, to: "SEATED" as const, auditAction: "MANUAL_SEAT", message: "Yalnız təsdiqlənmiş rezervasiyanı əyləşdirmək olar." }
    : { from: "SEATED" as const, to: "COMPLETED" as const, auditAction: "MANUAL_COMPLETE", message: "Yalnız əyləşdirilmiş rezervasiyanı tamamlamaq olar." };

  try {
    return await prisma.$transaction(async (tx): Promise<Result> => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM table_reservations WHERE id = ${reservationId}::uuid FOR UPDATE`;
      if (!locked.length) return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
      const reservation = await tx.tableReservation.findUnique({
        where: { id: reservationId },
        include: { venue: { select: { ownerId: true, staff: { select: { id: true } } } } },
      });
      if (!reservation) return { ok: false, code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", status: 404 };
      const authorized = reservation.venue.ownerId === actorUserId || reservation.venue.staff.some((member: { id: string }) => member.id === actorUserId);
      if (!authorized) return { ok: false, code: "FORBIDDEN", message: "Bu restoranın rezervasiyasını idarə etmək icazəniz yoxdur.", status: 403 };
      if (reservation.status !== transition.from) return { ok: false, code: "INVALID_STATUS_TRANSITION", message: transition.message, status: 409 };
      const updated = await tx.tableReservation.update({
        where: { id: reservation.id },
        data: { status: transition.to },
        include: { venue: { select: { id: true, name: true } }, table: { select: { id: true, name: true } } },
      });
      await tx.tableReservationAudit.create({
        data: {
          reservationId: reservation.id,
          actorUserId,
          action: transition.auditAction,
          fromStatus: transition.from,
          toStatus: transition.to,
          metadata: { source: "PARTNER_MANUAL" },
        },
      });
      return { ok: true, reservation: updated };
    }, { isolationLevel: "Serializable" });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    if (/40001|serialization failure|could not serialize/i.test(message)) {
      return { ok: false, code: "RESERVATION_CHANGED", message: "Rezervasiya eyni vaxtda dəyişdirilib. Yenidən yükləyib cəhd edin.", status: 409 };
    }
    throw cause;
  }
}
