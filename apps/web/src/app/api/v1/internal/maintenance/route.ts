import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { getNoShowEligibleAt } from "../../../../../lib/tableReservationPolicy";
import { processNotificationDeliveries } from "@/lib/notificationDelivery";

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
    // Waitlist holds are expired under their waitlist-row lock below. Excluding
    // them here keeps lock order consistent with the customer accept endpoint.
    where: {
      status: "HELD",
      expiresAt: { lte: now },
      NOT: { idempotencyKey: { startsWith: "waitlist:" } },
    },
    data: { status: "EXPIRED", expiresAt: null },
  });
  // Expire offers and pass the released table to the next compatible waiter.
  // Row locks make overlapping maintenance invocations safe: an offer and a waiter
  // can only be claimed by one worker at a time.
  const expiredOfferIds = await prisma.waitlistEntry.findMany({
    where: { status: "OFFERED", offerExpiresAt: { lte: now } },
    select: { id: true },
    orderBy: [{ offerExpiresAt: "asc" }, { createdAt: "asc" }],
    take: 200,
  });
  let expiredWaitlistOffers = 0;
  let promotedWaitlistOffers = 0;

  for (const expiredOffer of expiredOfferIds) {
    let promoted: { expired: boolean; promoted: boolean };
    try {
      promoted = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM waitlist_entries
        WHERE id = ${expiredOffer.id}::uuid
          AND status = 'OFFERED'
          AND offer_expires_at <= ${now}
        FOR UPDATE
      `;
      if (!locked.length) return { expired: false, promoted: false };

      const entry = await tx.waitlistEntry.findUnique({
        where: { id: expiredOffer.id },
        select: {
          id: true, venueId: true, offeredTableId: true, reservationDate: true,
          requestedStart: true, requestedEnd: true,
        },
      });
      if (!entry) return { expired: false, promoted: false };

      if (!entry.offeredTableId) {
        await tx.waitlistEntry.update({
          where: { id: entry.id },
          data: { status: "EXPIRED", offeredTableId: null, offerExpiresAt: null },
        });
        await tx.tableReservation.updateMany({
          where: { idempotencyKey: `waitlist:${entry.id}`, status: "HELD" },
          data: { status: "EXPIRED", expiresAt: null },
        });
        return { expired: true, promoted: false };
      }

      const table = await tx.restaurantTable.findUnique({
        where: { id: entry.offeredTableId },
        select: { id: true, venueId: true, name: true, capacity: true, minCapacity: true, isActive: true },
      });
      if (!table?.isActive || table.venueId !== entry.venueId) {
        await tx.waitlistEntry.update({
          where: { id: entry.id },
          data: { status: "EXPIRED", offeredTableId: null, offerExpiresAt: null },
        });
        await tx.tableReservation.updateMany({
          where: { idempotencyKey: `waitlist:${entry.id}`, status: "HELD" },
          data: { status: "EXPIRED", expiresAt: null },
        });
        return { expired: true, promoted: false };
      }

      const nextIds = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM waitlist_entries
        WHERE venue_id = ${entry.venueId}::uuid
          AND reservation_date = ${entry.reservationDate}::date
          AND status = 'WAITING'
          AND party_size BETWEEN ${table.minCapacity} AND ${table.capacity}
          AND requested_start >= ${entry.requestedStart}
          AND requested_end <= ${entry.requestedEnd}
        ORDER BY created_at ASC, id ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;
      if (!nextIds.length) {
        await tx.waitlistEntry.update({
          where: { id: entry.id },
          data: { status: "EXPIRED", offeredTableId: null, offerExpiresAt: null },
        });
        await tx.tableReservation.updateMany({
          where: { idempotencyKey: `waitlist:${entry.id}`, status: "HELD" },
          data: { status: "EXPIRED", expiresAt: null },
        });
        return { expired: true, promoted: false };
      }

      const next = await tx.waitlistEntry.findUnique({ where: { id: nextIds[0].id } });
      if (!next) return { expired: false, promoted: false };

      // Recheck the table interval before creating the hold. The database exclusion
      // constraint remains the final protection against a concurrent reservation.
      const conflict = await tx.tableReservation.findFirst({
        where: {
          tableId: table.id,
          status: { in: ["HELD", "CONFIRMED", "SEATED"] },
          // Exclude the expired offer's own HELD reservation. It is the hold
          // being released in this transaction, not a competing booking.
          NOT: { idempotencyKey: `waitlist:${entry.id}` },
          startsAt: { lt: next.requestedEnd },
          endsAt: { gt: next.requestedStart },
        },
        select: { id: true },
      });
      if (conflict) {
        // Keep the expired offer row and table reference as a retry marker. The
        // next maintenance pass can promote once the competing reservation clears.
        await tx.tableReservation.updateMany({
          where: { idempotencyKey: `waitlist:${entry.id}`, status: "HELD" },
          data: { status: "EXPIRED", expiresAt: null },
        });
        return { expired: false, promoted: false };
      }

      await tx.waitlistEntry.update({
        where: { id: entry.id },
        data: { status: "EXPIRED", offeredTableId: null, offerExpiresAt: null },
      });
      await tx.tableReservation.updateMany({
        where: { idempotencyKey: `waitlist:${entry.id}`, status: "HELD" },
        data: { status: "EXPIRED", expiresAt: null },
      });

      const offerExpiresAt = new Date(now.getTime() + 10 * 60_000);
      await tx.tableReservation.create({
        data: {
          bookingCode: `IST-WL-${next.id.slice(0, 8).toUpperCase()}`,
          userId: next.userId,
          venueId: next.venueId,
          tableId: table.id,
          reservationDate: next.reservationDate,
          startsAt: next.requestedStart,
          endsAt: next.requestedEnd,
          partySize: next.partySize,
          status: "HELD",
          expiresAt: offerExpiresAt,
          idempotencyKey: `waitlist:${next.id}`,
        },
      });
      const changed = await tx.waitlistEntry.updateMany({
        where: { id: next.id, status: "WAITING" },
        data: { status: "OFFERED", offeredTableId: table.id, offerExpiresAt },
      });
      if (!changed.count) throw new Error("WAITLIST_CANDIDATE_STATE_CHANGED");

      const venue = await tx.venue.findUnique({ where: { id: entry.venueId }, select: { name: true } });
      await tx.notification.create({
        data: {
          userId: next.userId,
          type: "WAITLIST_OFFER",
          title: "Boş masa təklifi",
          body: `${venue?.name ?? "Restoran"} restoranında ${table.name} masası 10 dəqiqəlik sizin üçün saxlanılıb.`,
          data: { waitlistId: next.id, venueId: entry.venueId },
        },
      });
      return { expired: true, promoted: true };
      });
    } catch (error) {
      const value = error as { code?: string; meta?: { code?: string; message?: string }; message?: string };
      const databaseCode = value?.meta?.code ?? value?.code ?? "";
      const message = `${value?.message ?? ""} ${value?.meta?.message ?? ""}`;
      const isReservationRace =
        ["P2002", "P2004", "P2010"].includes(databaseCode) ||
        message.includes("23P01") ||
        message.toLowerCase().includes("exclusion constraint");
      if (!isReservationRace) throw error;
      // The transaction rolled back, preserving the expired offer as a retry marker.
      // A later maintenance pass can safely retry after the competing write settles.
      continue;
    }

    if (promoted.expired) expiredWaitlistOffers += 1;
    if (promoted.promoted) promotedWaitlistOffers += 1;
  }
  const completedTableReservations = await prisma.tableReservation.updateMany({
    where: { status: "SEATED", endsAt: { lte: now } },
    data: { status: "COMPLETED" },
  });
  const noShowCandidates = await prisma.tableReservation.findMany({
    where: { status: "CONFIRMED", startsAt: { lte: now } },
    select: {
      id: true,
      userId: true,
      bookingCode: true,
      startsAt: true,
      venue: { select: { tableReservationPolicy: { select: { noShowGraceMinutes: true } } } },
    },
    take: 500,
    orderBy: { startsAt: "asc" },
  });
  let noShowReservations = 0;
  for (const candidate of noShowCandidates) {
    const graceMinutes = candidate.venue.tableReservationPolicy?.noShowGraceMinutes ?? 15;
    if (getNoShowEligibleAt(candidate.startsAt, graceMinutes) > now) continue;
    const changed = await prisma.tableReservation.updateMany({
      where: {
        id: candidate.id,
        status: "CONFIRMED",
        startsAt: { lte: new Date(now.getTime() - graceMinutes * 60_000) },
      },
      data: { status: "NO_SHOW" },
    });
    if (changed.count) {
      noShowReservations += 1;
      if (candidate.userId) {
        await prisma.notification.create({
          data: {
            userId: candidate.userId,
            type: "BOOKING_UPDATE",
            title: "Rezervasiya no-show kimi qeyd edildi",
            body: `Rezervasiya başlanğıcından ${graceMinutes} dəqiqəlik check-in güzəşti bitdi və restoran check-in qeydə almadı.`,
            data: { tableReservationId: candidate.id, bookingCode: candidate.bookingCode },
          },
        });
      }
    }
  }

  const configuredPoints = Number(process.env.LOYALTY_POINTS_PER_VISIT ?? "10");
  const pointsPerVisit = Number.isInteger(configuredPoints) && configuredPoints > 0 && configuredPoints <= 1000
    ? configuredPoints
    : 10;
  const rewardCandidates = await prisma.tableReservation.findMany({
    where: { status: "COMPLETED", userId: { not: null }, loyaltyTransaction: { is: null } },
    select: { id: true, userId: true },
    take: 500,
    orderBy: { endsAt: "asc" },
  });
  let loyaltyRewardsIssued = 0;
  for (const visit of rewardCandidates) {
    const customerUserId = visit.userId;
    if (!customerUserId) continue;
    try {
      const issued = await prisma.$transaction(async (tx) => {
        const account = await tx.loyaltyAccount.upsert({
          where: { userId: customerUserId },
          create: { userId: customerUserId },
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

  const notificationDeliveries = await processNotificationDeliveries(10);

  return NextResponse.json({
    ok: true,
    expiredEventBookingHolds: Number(expired[0]?.count ?? 0),
    completedEventBookings: Number(completed[0]?.count ?? 0),
    expiredTableReservationHolds: expiredTableHolds.count,
    expiredWaitlistOffers,
    promotedWaitlistOffers,
    completedTableReservations: completedTableReservations.count,
    noShowReservations,
    loyaltyRewardsIssued,
    notificationDeliveries,
    pointsPerCompletedVisit: pointsPerVisit,
    executedAt: new Date().toISOString(),
  });
}
