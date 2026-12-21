import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { isCustomerCancellationWindowClosed } from "@/lib/tableReservationPolicy";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Rezervasiyanı ləğv etmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Masa rezervasiyası üçün PostgreSQL aktiv olmalıdır.", 503);
  const { reservationId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);
  const reservation = await prisma.tableReservation.findUnique({
    where: { id: reservationId },
    include: { venue: { select: { ownerId: true, staff: { select: { id: true } } } }, table: { select: { capacity: true, minCapacity: true, isActive: true } } },
  });
  if (!reservation) return error("NOT_FOUND", "Rezervasiya tapılmadı.", 404);
  const isCustomer = reservation.userId === dbUser.id;
  const isPartner = user.role === "PARTNER" &&
    (reservation.venue.ownerId === dbUser.id || reservation.venue.staff.some((staff) => staff.id === dbUser.id));
  if (!isCustomer && !isPartner) return error("FORBIDDEN", "Bu rezervasiyanı ləğv etmək icazəniz yoxdur.", 403);
  const now = new Date();
  if (!["HELD", "CONFIRMED"].includes(reservation.status) || reservation.startsAt <= now) {
    return error("INVALID_STATE", "Rezervasiya yalnız başlanğıc vaxtından əvvəl ləğv edilə bilər.", 409);
  }
  if (isCustomer) {
    const policy = await prisma.tableReservationPolicy.findUnique({ where: { venueId: reservation.venueId } });
    const cutoffMinutes = policy?.customerCancellationCutoffMinutes ?? 60;
    const cancellationDeadline = new Date(reservation.startsAt.getTime() - cutoffMinutes * 60_000);
    if (isCustomerCancellationWindowClosed(reservation.startsAt, now, cutoffMinutes)) {
      return error("CANCELLATION_WINDOW_CLOSED", `Müştəri ləğvi rezervasiya başlamazdan ən azı ${cutoffMinutes} dəqiqə əvvəl edilməlidir. Restoran əməkdaşı rezervasiyanı idarə edə bilər.`, 409);
    }
  }

  const cancelled = await prisma.$transaction(async (tx) => {
    const updated = await tx.tableReservation.updateMany({
      where: { id: reservation.id, status: reservation.status, startsAt: { gt: new Date() } },
      data: { status: "CANCELLED" },
    });
    if (!updated.count) return false;
    await tx.notification.create({
      data: {
        userId: reservation.userId,
        type: "BOOKING_UPDATE",
        title: "Rezervasiya ləğv edildi",
        body: `${reservation.bookingCode} kodlu masa rezervasiyanız ləğv edildi.`,
        data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
      },
    });
    return true;
  });
  if (!cancelled) return error("INVALID_STATE", "Rezervasiya statusu dəyişib. Yenidən yoxlayın.", 409);

  // Offer the newly released interval to the oldest compatible waitlist entry.
  const candidate = await prisma.waitlistEntry.findFirst({
    where: {
      venueId: reservation.venueId,
      reservationDate: reservation.reservationDate,
      requestedStart: { gte: reservation.startsAt },
      requestedEnd: { lte: reservation.endsAt },
      partySize: { gte: reservation.table.minCapacity, lte: reservation.table.capacity },
      status: "WAITING",
    },
    orderBy: { createdAt: "asc" },
  });
  let waitlistOffer: { id: string; expiresAt: string } | null = null;
  if (candidate && reservation.table.isActive) {
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    try {
      await prisma.$transaction(async (tx) => {
        await tx.tableReservation.create({
          data: {
            bookingCode: `IST-WL-${candidate.id.slice(0, 8).toUpperCase()}`,
            userId: candidate.userId,
            venueId: candidate.venueId,
            tableId: reservation.tableId,
            reservationDate: candidate.reservationDate,
            startsAt: candidate.requestedStart,
            endsAt: candidate.requestedEnd,
            partySize: candidate.partySize,
            status: "HELD",
            idempotencyKey: `waitlist:${candidate.id}`,
            expiresAt,
          },
        });
        await tx.waitlistEntry.update({
          where: { id: candidate.id },
          data: { status: "OFFERED", offeredTableId: reservation.tableId, offerExpiresAt: expiresAt },
        });
        await tx.notification.create({
          data: {
            userId: candidate.userId,
            type: "WAITLIST_OFFER",
            title: "Restoranda yer boşaldı",
            body: "Gözləmə siyahısında olduğunuz vaxt üçün masa təklif olunur. Təklif 10 dəqiqə qüvvədədir.",
            data: { waitlistEntryId: candidate.id, venueId: candidate.venueId },
          },
        });
      });
      waitlistOffer = { id: candidate.id, expiresAt: expiresAt.toISOString() };
    } catch {
      // Cancellation remains successful even if a concurrent booking wins the released interval.
      waitlistOffer = null;
    }
  }

  return NextResponse.json({ cancelled: true, waitlistOffer });
}
