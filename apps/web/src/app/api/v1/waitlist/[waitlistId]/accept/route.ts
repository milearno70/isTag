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
  const entry = await prisma.waitlistEntry.findUnique({ where: { id: waitlistId } });
  if (!entry || entry.userId !== dbUser.id) return error("NOT_FOUND", "Gözləmə siyahısı təklifi tapılmadı.", 404);
  if (entry.status !== "OFFERED" || !entry.offerExpiresAt || entry.offerExpiresAt <= new Date()) {
    return error("OFFER_EXPIRED", "Masa təklifinin müddəti bitib.", 409);
  }
  const reservation = await prisma.tableReservation.findUnique({ where: { idempotencyKey: `waitlist:${entry.id}` } });
  if (!reservation || reservation.status !== "HELD" || !reservation.expiresAt || reservation.expiresAt <= new Date()) {
    await prisma.waitlistEntry.update({ where: { id: entry.id }, data: { status: "EXPIRED" } });
    return error("OFFER_EXPIRED", "Masa artıq əlçatan deyil.", 409);
  }

  const qrToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(qrToken).digest("hex");
  const confirmedAt = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const changed = await tx.tableReservation.updateMany({
        where: { id: reservation.id, status: "HELD", expiresAt: { gt: confirmedAt } },
        data: { status: "CONFIRMED", expiresAt: null },
      });
      if (!changed.count) throw new Error("OFFER_EXPIRED");
      await tx.qRCheckIn.create({ data: { tableReservationId: reservation.id, tokenHash } });
      await tx.waitlistEntry.update({ where: { id: entry.id }, data: { status: "ACCEPTED" } });
      await tx.notification.create({
        data: {
          userId: dbUser.id,
          type: "BOOKING_UPDATE",
          title: "Masa rezervasiyası təsdiqləndi",
          body: "Gözləmə siyahısı təklifini qəbul etdiniz. Rezervasiya təsdiqləndi.",
          data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
        },
      });
    });
  } catch {
    return error("OFFER_EXPIRED", "Masa təklifi artıq qəbul edilə bilmir.", 409);
  }
  return NextResponse.json({ accepted: true, bookingCode: reservation.bookingCode, qrToken });
}
