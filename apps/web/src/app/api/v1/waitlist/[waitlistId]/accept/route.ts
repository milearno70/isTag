import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ waitlistId: string }> },
) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Təklifi qəbul etmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Waitlist üçün PostgreSQL aktiv olmalıdır.", 503);

  const { waitlistId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);

  const qrToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(qrToken).digest("hex");
  const confirmedAt = new Date();

  const result = await prisma.$transaction(async (tx) => {
    // Acceptance and maintenance expiry must serialize on the same waitlist row.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM waitlist_entries
      WHERE id = ${waitlistId}::uuid
        AND user_id = ${dbUser.id}::uuid
        AND status = 'OFFERED'
      FOR UPDATE
    `;
    if (!locked.length) return { kind: "expired" as const };

    const entry = await tx.waitlistEntry.findUnique({ where: { id: waitlistId } });
    if (!entry || entry.userId !== dbUser.id || !entry.offerExpiresAt || entry.offerExpiresAt <= confirmedAt) {
      await tx.waitlistEntry.updateMany({
        where: { id: waitlistId, userId: dbUser.id, status: "OFFERED" },
        data: { status: "EXPIRED", offeredTableId: null, offerExpiresAt: null },
      });
      await tx.tableReservation.updateMany({
        where: { idempotencyKey: `waitlist:${waitlistId}`, status: "HELD" },
        data: { status: "EXPIRED", expiresAt: null },
      });
      return { kind: "expired" as const };
    }

    const reservation = await tx.tableReservation.findUnique({
      where: { idempotencyKey: `waitlist:${entry.id}` },
    });
    if (!reservation || reservation.status !== "HELD" || !reservation.expiresAt || reservation.expiresAt <= confirmedAt) {
      await tx.waitlistEntry.update({
        where: { id: entry.id },
        data: { status: "EXPIRED", offeredTableId: null, offerExpiresAt: null },
      });
      return { kind: "expired" as const };
    }

    const changed = await tx.tableReservation.updateMany({
      where: { id: reservation.id, status: "HELD", expiresAt: { gt: confirmedAt } },
      data: { status: "CONFIRMED", expiresAt: null },
    });
    if (!changed.count) return { kind: "expired" as const };

    await tx.qRCheckIn.create({ data: { tableReservationId: reservation.id, tokenHash } });
    const accepted = await tx.waitlistEntry.updateMany({
      where: { id: entry.id, userId: dbUser.id, status: "OFFERED" },
      data: { status: "ACCEPTED", offerExpiresAt: null },
    });
    if (!accepted.count) throw new Error("WAITLIST_ACCEPT_STATE_CHANGED");

    await tx.notification.create({
      data: {
        userId: dbUser.id,
        type: "BOOKING_UPDATE",
        title: "Masa rezervasiyası təsdiqləndi",
        body: "Gözləmə siyahısı təklifini qəbul etdiniz. Rezervasiya təsdiqləndi.",
        data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
      },
    });
    return { kind: "accepted" as const, bookingCode: reservation.bookingCode };
  });

  if (result.kind === "expired") return error("OFFER_EXPIRED", "Masa təklifi artıq qəbul edilə bilmir.", 409);
  return NextResponse.json({ accepted: true, bookingCode: result.bookingCode, qrToken });
}
