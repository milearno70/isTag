import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    return NextResponse.json({ code: "CRON_NOT_CONFIGURED", message: "CRON_SECRET konfiqurasiya edilməyib və ya kifayət qədər güclü deyil." }, { status: 503 });
  }

  const suppliedBuffer = Buffer.from(request.headers.get("authorization") ?? "");
  const expectedBuffer = Buffer.from("Bearer " + secret);
  if (suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "İcazə yoxdur." }, { status: 401 });
  }

  try {
    if (!isPrismaPersistenceEnabled()) {
      return NextResponse.json({ code: "DATABASE_DISABLED", message: "PostgreSQL persistence aktiv deyil." }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ code: "DATABASE_DISABLED", message: "PostgreSQL production konfiqurasiyası hazır deyil." }, { status: 503 });
  }

  const now = new Date();
  const expired = await prisma.$queryRaw<Array<{ count: number }>>`SELECT istag_expire_held_bookings() AS count`;
  const completed = await prisma.$queryRaw<Array<{ count: number }>>`SELECT istag_complete_past_bookings() AS count`;
  const expiredTableHolds = await prisma.tableReservation.updateMany({
    where: { status: "HELD", expiresAt: { lte: now } },
    data: { status: "EXPIRED" },
  });
  const expiredWaitlistOffers = await prisma.waitlistEntry.updateMany({
    where: { status: "OFFERED", offerExpiresAt: { lte: now } },
    data: { status: "EXPIRED", offeredTableId: null },
  });
  const completedTableReservations = await prisma.tableReservation.updateMany({
    where: { status: "SEATED", endsAt: { lte: now } },
    data: { status: "COMPLETED" },
  });
  const noShowCandidates = await prisma.tableReservation.findMany({
    where: { status: "CONFIRMED", endsAt: { lte: now } },
    select: { id: true, userId: true, bookingCode: true },
    take: 500,
    orderBy: { endsAt: "asc" },
  });
  let noShowReservations = 0;
  for (const candidate of noShowCandidates) {
    const changed = await prisma.tableReservation.updateMany({
      where: { id: candidate.id, status: "CONFIRMED", endsAt: { lte: now } },
      data: { status: "NO_SHOW" },
    });
    if (changed.count) {
      noShowReservations += 1;
      await prisma.notification.create({
        data: {
          userId: candidate.userId,
          type: "BOOKING_UPDATE",
          title: "Rezervasiya no-show kimi qeyd edildi",
          body: "Rezervasiya vaxtı bitdi və restoran check-in qeydə almadı.",
          data: { tableReservationId: candidate.id, bookingCode: candidate.bookingCode },
        },
      });
    }
  }

  const configuredPoints = Number(process.env.LOYALTY_POINTS_PER_VISIT ?? "10");
  const pointsPerVisit = Number.isInteger(configuredPoints) && configuredPoints > 0 && configuredPoints <= 1000
    ? configuredPoints
    : 10;
  const rewardCandidates = await prisma.tableReservation.findMany({
    where: { status: "COMPLETED", loyaltyTransaction: { is: null } },
    select: { id: true, userId: true },
    take: 500,
    orderBy: { endsAt: "asc" },
  });
  let loyaltyRewardsIssued = 0;
  for (const visit of rewardCandidates) {
    try {
      const issued = await prisma.$transaction(async (tx) => {
        const account = await tx.loyaltyAccount.upsert({
          where: { userId: visit.userId },
          create: { userId: visit.userId },
          update: {},
        });
        const existing = await tx.loyaltyTransaction.findUnique({
          where: { tableReservationId: visit.id },
          select: { id: true },
        });
        if (existing) return false;
        await tx.loyaltyTransaction.create({
          data: {
            accountId: account.id,
            tableReservationId: visit.id,
            type: "EARN",
            points: pointsPerVisit,
            idempotencyKey: `table-visit:${visit.id}`,
            description: "Tamamlanmış restoran ziyarəti",
          },
        });
        await tx.loyaltyAccount.update({
          where: { id: account.id },
          data: { pointsBalance: { increment: pointsPerVisit }, lifetimePoints: { increment: pointsPerVisit } },
        });
        return true;
      });
      if (issued) loyaltyRewardsIssued += 1;
    } catch (error) {
      // A concurrent maintenance run may have awarded the same visit; the unique key prevents double credit.
      if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
    }
  }

  return NextResponse.json({
    ok: true,
    expiredEventBookingHolds: Number(expired[0]?.count ?? 0),
    completedEventBookings: Number(completed[0]?.count ?? 0),
    expiredTableReservationHolds: expiredTableHolds.count,
    expiredWaitlistOffers: expiredWaitlistOffers.count,
    completedTableReservations: completedTableReservations.count,
    noShowReservations,
    loyaltyRewardsIssued,
    pointsPerCompletedVisit: pointsPerVisit,
    executedAt: new Date().toISOString(),
  });
}
