import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { confirmPrismaPayment, getPrismaReservation } from "@/lib/prismaRepository";
import { NextRequest, NextResponse } from "next/server";
import { getFirestoreReservationAsCaller, verifyFirebaseBearerToken } from "@/lib/firebaseServerAuth";
import { applyPaymentWebhook, getReservationLockContext, getUserReservation, getWebhookSecret } from "@/lib/mockStore";
import { verifyHostedPaymentStatus } from "@/lib/paymentGateway";
import { extendReservationLock } from "@/lib/redisState";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    reservationId?: string;
    gateway?: "epoint" | "stripe";
    sessionId?: string;
    attemptId?: string;
  } | null;

  const reservationId = typeof body?.reservationId === "string" ? body.reservationId.trim() : "";
  const gateway = body?.gateway === "epoint" || body?.gateway === "stripe" ? body.gateway : null;
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : undefined;
  const attemptId = typeof body?.attemptId === "string" ? body.attemptId.trim() : undefined;

  if (!reservationId || !gateway) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "reservationId və gateway tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  let isFirestoreOwned = false;
  let authenticatedUserId: string | undefined;
  const fbCaller = isPrismaPersistenceEnabled() ? null : await verifyFirebaseBearerToken(request.headers.get("authorization"));
  if (fbCaller) {
    const fsRes = await getFirestoreReservationAsCaller(fbCaller.idToken, reservationId);
    if (fsRes && fsRes.ownerId === fbCaller.uid) {
      isFirestoreOwned = true;
    }
  }

  if (!isFirestoreOwned) {
    const user = await getRequestAppUser(request);
    if (!user) {
      return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
    }
    authenticatedUserId = user.id;
    const owned = isPrismaPersistenceEnabled()
      ? await getPrismaReservation(user, reservationId)
      : getUserReservation(user.id, reservationId);
    if (owned.status !== 200) {
      return NextResponse.json(
        { code: owned.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: owned.message, details: [] },
        { status: owned.status },
      );
    }
  }

  if (gateway === "epoint" && !isPrismaPersistenceEnabled()) {
    return NextResponse.json({ code: "PERSISTENCE_REQUIRED", message: "Epoint status yoxlaması üçün PostgreSQL persistence tələb olunur.", details: [] }, { status: 503 });
  }
  let epointAttemptId: string | undefined;
  let epointTransactionId: string | undefined;
  if (gateway === "epoint") {
    if (!attemptId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)) {
      return NextResponse.json({ code: "ATTEMPT_REQUIRED", message: "Epoint payment attempt identifikatoru yanlışdır.", details: [] }, { status: 400 });
    }
    const attempt = await prisma.paymentAttempt.findFirst({
      where: { id: attemptId, bookingId: reservationId, provider: "epoint" },
      select: { id: true, providerTxId: true, status: true },
    });
    if (!attempt) return NextResponse.json({ code: "ATTEMPT_NOT_FOUND", message: "Ödəniş cəhdi tapılmadı.", details: [] }, { status: 404 });
    if (!attempt.providerTxId) {
      return NextResponse.json({ verified: false, outcome: "PENDING", message: "Epoint əməliyyat identifikatoru hələ qeydə alınmayıb." }, { status: 202 });
    }
    epointAttemptId = attempt.id;
    epointTransactionId = attempt.providerTxId;
    const persistedPayment = await prisma.payment.findFirst({
      where: { bookingId: reservationId, provider: "epoint", providerTxId: epointTransactionId },
      include: {
        booking: { select: { status: true } },
        refunds: { where: { status: "REQUESTED" }, select: { id: true } },
      },
    });
    if (persistedPayment) {
      return NextResponse.json({
        verified: true,
        outcome: "PAID",
        bookingStatus: persistedPayment.booking.status,
        refundQueued: persistedPayment.refunds.length > 0,
      }, { status: 200 });
    }
  }

  const check = await verifyHostedPaymentStatus({
    gateway,
    reservationId,
    sessionId,
    providerTransactionId: epointTransactionId,
  });

  if (!check.verified) {
    if (check.outcome === "PENDING") {
      return NextResponse.json({ verified: false, outcome: "PENDING", message: "Epoint ödəniş statusu hələ emal olunur." }, { status: 202 });
    }
    if (gateway === "epoint" && epointAttemptId) {
      await prisma.paymentAttempt.updateMany({
        where: { id: epointAttemptId, status: { in: ["CREATED", "PENDING"] } },
        data: { status: "FAILED" },
      });
    }
    return NextResponse.json({ verified: false, outcome: "FAILED" }, { status: 200 });
  }

  let shouldExtendLock = false;
  let bookingStatus: string | undefined;
  let refundQueued = false;
  if (!isFirestoreOwned) {
    if (isPrismaPersistenceEnabled()) {
      if (!check.amountQepik || !check.providerTransactionId) {
        return NextResponse.json({ verified: false, outcome: "FAILED" }, { status: 200 });
      }
      const payment = await confirmPrismaPayment({
        reservationId,
        provider: gateway,
        providerTransactionId: check.providerTransactionId,
        idempotencyKey: gateway + ":" + check.providerTransactionId,
        amountQepik: check.amountQepik,
        rawPayload: check.rawPayload ?? {},
      });
      bookingStatus = payment.booking_status;
      refundQueued = payment.refund_requested;
      shouldExtendLock = payment.booking_status === "CONFIRMED";
      if (epointAttemptId) {
        await prisma.paymentAttempt.update({ where: { id: epointAttemptId }, data: { status: "VERIFIED" } });
      }
    } else {
      const applied = applyPaymentWebhook(getWebhookSecret(), reservationId, "PAID");
      if (applied.status !== 204) {
        return NextResponse.json({ verified: false, outcome: "FAILED" }, { status: applied.status });
      }
      const refreshed = authenticatedUserId ? getUserReservation(authenticatedUserId, reservationId) : null;
      bookingStatus = refreshed?.status === 200 ? refreshed.reservation.status : undefined;
      refundQueued = refreshed?.status === 200 && (refreshed.reservation.status === "EXPIRED" || refreshed.reservation.status === "CANCELLED");
      shouldExtendLock = refreshed?.status === 200 && refreshed.reservation.status === "CONFIRMED";
    }
  }

  if (!isFirestoreOwned && shouldExtendLock) {
    const lock = getReservationLockContext(reservationId);
    if (lock) {
      await extendReservationLock({ hallId: lock.hallId, date: lock.date, slot: "FULL_DAY" }, lock.token, 24 * 60 * 60);
    }
  }

  return NextResponse.json({ verified: true, outcome: "PAID", isFirestore: isFirestoreOwned, bookingStatus, refundQueued }, { status: 200 });
}
