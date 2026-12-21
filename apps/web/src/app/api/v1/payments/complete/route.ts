import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { confirmPrismaPayment, getPrismaReservation } from "@/lib/prismaRepository";
import { NextRequest, NextResponse } from "next/server";
import { applyPaymentWebhook, getReservationLockContext, getUserReservation, getWebhookSecret } from "@/lib/mockStore";
import { getPaymentGatewayStatus } from "@/lib/paymentGateway";
import { extendReservationLock } from "@/lib/redisState";

export async function POST(request: NextRequest) {
  if (getPaymentGatewayStatus().mode === "live") {
    return NextResponse.json(
      {
        code: "LIVE_GATEWAY_REQUIRED",
        message: "Real ödəniş şlüzü aktivdir; ödəniş bank səhifəsi üzərindən tamamlanmalıdır.",
        details: [],
      },
      { status: 409 },
    );
  }

  const user = await getRequestAppUser(request);
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    reservationId?: string;
    outcome?: "PAID" | "FAILED";
  } | null;

  const reservationId = body?.reservationId ?? "";
  const outcome = body?.outcome === "PAID" ? "PAID" : "FAILED";

  const owned = isPrismaPersistenceEnabled()
    ? await getPrismaReservation(user, reservationId)
    : getUserReservation(user.id, reservationId);
  if (owned.status !== 200) {
    return NextResponse.json(
      { code: owned.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: owned.message, details: [] },
      { status: owned.status },
    );
  }

  let shouldExtendLock = false;
  let refundQueued = false;
  let bookingStatus: string | undefined;
  if (isPrismaPersistenceEnabled()) {
    if (outcome === "PAID" && owned.status === 200) {
      const payment = await confirmPrismaPayment({
        reservationId,
        provider: "sandbox",
        providerTransactionId: "sandbox:" + reservationId,
        idempotencyKey: "sandbox:" + reservationId,
        amountQepik: owned.reservation.quote.deposit,
        rawPayload: { source: "local-sandbox", reservationId },
      });
      bookingStatus = payment.booking_status;
      refundQueued = payment.refund_requested;
      shouldExtendLock = payment.booking_status === "CONFIRMED";
    }
  } else {
    const res = applyPaymentWebhook(getWebhookSecret(), reservationId, outcome);
    if (res.status !== 204) {
      return NextResponse.json({ code: "ERROR", message: res.message, details: [] }, { status: res.status });
    }
  }

  const after = isPrismaPersistenceEnabled()
    ? await getPrismaReservation(user, reservationId)
    : getUserReservation(user.id, reservationId);
  if (!isPrismaPersistenceEnabled()) {
    bookingStatus = after.status === 200 ? after.reservation.status : undefined;
    refundQueued = outcome === "PAID" && after.status === 200 &&
      (after.reservation.status === "EXPIRED" || after.reservation.status === "CANCELLED");
    shouldExtendLock = outcome === "PAID" && after.status === 200 && after.reservation.status === "CONFIRMED";
  }

  if (shouldExtendLock) {
    const lock = getReservationLockContext(reservationId);
    if (lock) {
      await extendReservationLock({ hallId: lock.hallId, date: lock.date, slot: "FULL_DAY" }, lock.token, 24 * 60 * 60);
    }
  }

  return NextResponse.json({ ok: true, refundQueued, lateRefundQueued: refundQueued, bookingStatus }, { status: 200 });
}
