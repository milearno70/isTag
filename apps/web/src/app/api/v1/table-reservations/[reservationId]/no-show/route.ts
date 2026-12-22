import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { getNoShowEligibleAt } from "../../../../../../lib/tableReservationPolicy";

export async function POST(request: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  if (user.role !== "PARTNER") return NextResponse.json({ code: "FORBIDDEN", message: "No-show statusunu yalnız restoran əməkdaşı dəyişə bilər.", details: [] }, { status: 403 });
  if (!isPrismaPersistenceEnabled()) return NextResponse.json({ code: "PERSISTENCE_DISABLED", message: "No-show üçün PostgreSQL aktiv olmalıdır.", details: [] }, { status: 503 });
  const { reservationId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return NextResponse.json({ code: "USER_NOT_FOUND", message: "Partnyor hesabı tapılmadı.", details: [] }, { status: 404 });
  const reservation = await prisma.tableReservation.findUnique({
    where: { id: reservationId },
    include: { venue: { select: { ownerId: true, staff: { select: { id: true } } } } },
  });
  if (!reservation) return NextResponse.json({ code: "NOT_FOUND", message: "Rezervasiya tapılmadı.", details: [] }, { status: 404 });
  const authorized = reservation.venue.ownerId === dbUser.id || reservation.venue.staff.some((staff) => staff.id === dbUser.id);
  if (!authorized) return NextResponse.json({ code: "FORBIDDEN", message: "Bu restoranın rezervasiyasını idarə etmək icazəniz yoxdur.", details: [] }, { status: 403 });
  const policy = await prisma.tableReservationPolicy.findUnique({ where: { venueId: reservation.venueId } });
  const graceMinutes = policy?.noShowGraceMinutes ?? 15;
  const noShowEligibleAt = getNoShowEligibleAt(reservation.startsAt, graceMinutes);
  const now = new Date();
  if (reservation.status !== "CONFIRMED" || noShowEligibleAt > now) {
    return NextResponse.json({
      code: "NO_SHOW_GRACE_ACTIVE",
      message: `No-show yalnız başlanğıc vaxtından ${graceMinutes} dəqiqə sonra qeyd edilə bilər.`,
      eligibleAt: noShowEligibleAt.toISOString(),
      details: [],
    }, { status: 409 });
  }
  const result = await prisma.tableReservation.updateMany({
    where: { id: reservation.id, status: "CONFIRMED", startsAt: { lte: new Date(now.getTime() - graceMinutes * 60_000) } },
    data: { status: "NO_SHOW" },
  });
  if (!result.count) return NextResponse.json({ code: "INVALID_STATE", message: "Rezervasiya statusu dəyişib.", details: [] }, { status: 409 });
  if (reservation.userId) {
    await prisma.notification.create({
      data: {
        userId: reservation.userId,
        type: "BOOKING_UPDATE",
        title: "Rezervasiya tamamlanmadı",
        body: "Restoran rezervasiyanıza gəlmədiyinizi qeyd etdi.",
        data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
      },
    });
  }
  return NextResponse.json({ noShow: true, bookingCode: reservation.bookingCode });
}
