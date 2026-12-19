import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getRequestAppUser(_request);
  if (!user) return error("UNAUTHORIZED", "QR kodunu yeniləmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "QR kodu üçün PostgreSQL aktiv olmalıdır.", 503);
  const { reservationId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);
  const reservation = await prisma.tableReservation.findUnique({
    where: { id: reservationId },
    include: { qrCheckIn: true },
  });
  if (!reservation || reservation.userId !== dbUser.id) return error("NOT_FOUND", "Rezervasiya tapılmadı.", 404);
  if (reservation.status !== "CONFIRMED") return error("INVALID_STATE", "QR kodu yalnız təsdiqlənmiş rezervasiya üçün yenilənə bilər.", 409);
  if (reservation.qrCheckIn?.checkedInAt) return error("ALREADY_CHECKED_IN", "Check-in edilmiş QR kodu yenilənə bilməz.", 409);

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  if (reservation.qrCheckIn) {
    await prisma.qRCheckIn.update({
      where: { id: reservation.qrCheckIn.id },
      data: { tokenHash, checkedInAt: null, checkedInById: null },
    });
  } else {
    await prisma.qRCheckIn.create({ data: { tableReservationId: reservation.id, tokenHash } });
  }
  return NextResponse.json({ qrToken: token, bookingCode: reservation.bookingCode });
}
