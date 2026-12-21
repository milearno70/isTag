import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Rezervasiyanı yalnız restoran partnyoru ləğv edə bilər.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Rezervasiya ləğvi üçün PostgreSQL aktiv olmalıdır.", 503);
  const { reservationId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404);
  const reservation = await prisma.tableReservation.findUnique({
    where: { id: reservationId },
    include: {
      venue: { select: { id: true, name: true, ownerId: true, staff: { select: { id: true } } } },
      table: { select: { id: true, name: true, capacity: true, minCapacity: true, isActive: true } },
    },
  });
  if (!reservation) return error("NOT_FOUND", "Rezervasiya tapılmadı.", 404);
  if (reservation.venue.ownerId !== dbUser.id && !reservation.venue.staff.some((staff) => staff.id === dbUser.id)) {
    return error("FORBIDDEN", "Bu restoranın rezervasiyasını ləğv etmək icazəniz yoxdur.", 403);
  }
  if (!["HELD", "CONFIRMED"].includes(reservation.status) || reservation.startsAt <= new Date()) {
    return error("INVALID_STATE", "Rezervasiya yalnız başlanğıc vaxtından əvvəl ləğv edilə bilər.", 409);
  }
  const cancelled = await prisma.$transaction(async (tx) => {
    const changed = await tx.tableReservation.updateMany({
      where: { id: reservation.id, status: reservation.status, startsAt: { gt: new Date() } },
      data: { status: "CANCELLED" },
    });
    if (!changed.count) return false;
    if (reservation.userId) {
      await tx.notification.create({
        data: {
          userId: reservation.userId,
          type: "BOOKING_UPDATE",
          title: "Restoran rezervasiyanı ləğv etdi",
          body: `${reservation.venue.name} restoranı ${reservation.bookingCode} kodlu masa rezervasiyasını ləğv etdi.`,
          data: { tableReservationId: reservation.id, bookingCode: reservation.bookingCode },
        },
      });
    }
    return true;
  });
  if (!cancelled) return error("INVALID_STATE", "Rezervasiya statusu dəyişib.", 409);

  let offered = false;
  if (reservation.table.isActive) {
    const candidate = await prisma.waitlistEntry.findFirst({
      where: {
        venueId: reservation.venueId,
        status: "WAITING",
        partySize: { gte: reservation.table.minCapacity, lte: reservation.table.capacity },
        requestedStart: { gte: reservation.startsAt },
        requestedEnd: { lte: reservation.endsAt },
      },
      orderBy: [{ createdAt: "asc" }],
    });
    if (candidate) {
      const offerExpiresAt = new Date(Date.now() + 10 * 60_000);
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
              expiresAt: offerExpiresAt,
              idempotencyKey: `waitlist:${candidate.id}`,
            },
          });
          await tx.waitlistEntry.update({
            where: { id: candidate.id },
            data: { status: "OFFERED", offeredTableId: reservation.tableId, offerExpiresAt },
          });
          await tx.notification.create({
            data: {
              userId: candidate.userId,
              type: "WAITLIST_OFFER",
              title: "Boş masa təklifi",
              body: `${reservation.venue.name} restoranında masa 10 dəqiqəlik sizin üçün saxlanılıb.`,
              data: { waitlistId: candidate.id, venueId: reservation.venueId },
            },
          });
        });
        offered = true;
      } catch {
        offered = false;
      }
    }
  }
  return NextResponse.json({ cancelled: true, waitlistOfferCreated: offered });
}
