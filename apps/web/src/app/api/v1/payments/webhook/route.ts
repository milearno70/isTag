import { NextRequest, NextResponse } from "next/server";
import { applyPaymentWebhook, getReservationLockContext, getWebhookSecret } from "@/lib/mockStore";
import {
  verifyEpointWebhook,
  verifyGenericHmacWebhookSignature,
  verifyStripeWebhookSignature,
} from "@/lib/paymentGateway";
import { extendReservationLock } from "@/lib/redisState";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { confirmPrismaPayment } from "@/lib/prismaRepository";

async function processVerifiedPayment(input: { reservationId: string; outcome: "PAID" | "FAILED"; provider: string; providerTransactionId: string; idempotencyKey: string; amountQepik: number; rawPayload: Record<string, unknown> }): Promise<boolean> {
  const persistenceEnabled = isPrismaPersistenceEnabled();
  if (input.outcome !== "PAID") {
    // Keep Epoint attempt state reconciled when the provider sends a signed decline.
    // Never downgrade a payment attempt that has already been verified.
    if (persistenceEnabled && input.provider === "epoint") {
      await prisma.paymentAttempt.updateMany({
        where: {
          bookingId: input.reservationId,
          provider: "epoint",
          providerTxId: input.providerTransactionId,
          status: { in: ["CREATED", "PENDING"] },
        },
        data: { status: "FAILED" },
      });
    }
    return false;
  }
  if (persistenceEnabled) {
    const result = await confirmPrismaPayment({ ...input, rawPayload: input.rawPayload });
    if (input.provider === "epoint") {
      await prisma.paymentAttempt.updateMany({
        where: {
          bookingId: input.reservationId,
          provider: "epoint",
          providerTxId: input.providerTransactionId,
          status: { in: ["CREATED", "PENDING"] },
        },
        data: { status: "VERIFIED" },
      });
    }
    return result.booking_status === "CONFIRMED";
  }
  const result = applyPaymentWebhook(getWebhookSecret(), input.reservationId, input.outcome);
  if (result.status !== 204) {
    const error = new Error(result.message);
    Object.assign(error, { status: result.status });
    throw error;
  }
  return true;
}

async function extendConfirmedReservationLock(reservationId: string) {
  const lock = getReservationLockContext(reservationId);
  if (lock) {
    await extendReservationLock({ hallId: lock.hallId, date: lock.date, slot: "FULL_DAY" }, lock.token, 24 * 60 * 60);
  }
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const stripeSig = request.headers.get("stripe-signature");
  const genericSig = request.headers.get("X-Signature");

  // 1. Stripe signed webhook (`stripe-signature: t=...,v1=...`)
  if (stripeSig) {
    const stripeSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
    if (!verifyStripeWebhookSignature(rawBody, stripeSig, stripeSecret)) {
      return NextResponse.json({ code: "UNAUTHORIZED", message: "Yanlış Stripe webhook imzası.", details: [] }, { status: 401 });
    }
    let event: {
      id?: string;
      type?: string;
      data?: { object?: { metadata?: { reservationId?: string }; payment_status?: string; amount_total?: number; currency?: string; payment_intent?: string | { id?: string } } };
    };
    try {
      event = JSON.parse(rawBody) as typeof event;
    } catch {
      return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
    }

    const reservationId = event.data?.object?.metadata?.reservationId ?? "";
    if (!reservationId) {
      return new NextResponse(null, { status: 204 });
    }
    const outcome =
      (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && event.data?.object?.payment_status === "paid"
        ? "PAID"
        : event.type === "checkout.session.async_payment_failed"
          ? "FAILED"
          : null;

    if (!outcome) {
      return new NextResponse(null, { status: 204 });
    }

    if (outcome === "PAID") {
      const amountQepik = event.data?.object?.amount_total;
      const intent = event.data?.object?.payment_intent;
      const providerTransactionId = typeof intent === "string" ? intent : intent?.id ?? "";
      if (!Number.isSafeInteger(amountQepik) || !providerTransactionId || !event.id || event.data?.object?.currency?.toLowerCase() !== "azn") {
        return NextResponse.json({ code: "BAD_REQUEST", message: "Stripe ödəniş məbləği və identifikatoru yoxdur.", details: [] }, { status: 400 });
      }
      try {
        const shouldExtendLock = await processVerifiedPayment({ reservationId, outcome, provider: "stripe", providerTransactionId, idempotencyKey: `stripe:${providerTransactionId}`, amountQepik: amountQepik as number, rawPayload: event as Record<string, unknown> });
        if (shouldExtendLock) await extendConfirmedReservationLock(reservationId);
      } catch (error) {
        const status = Number((error as { status?: number })?.status) || 422;
        return NextResponse.json({ code: "PAYMENT_PROCESSING_FAILED", message: error instanceof Error ? error.message : "Ödəniş təsdiqlənmədi.", details: [] }, { status });
      }
    } else if (!isPrismaPersistenceEnabled()) {
      const shouldExtendLock = await processVerifiedPayment({ reservationId, outcome, provider: "stripe", providerTransactionId: event.id ?? reservationId, idempotencyKey: `stripe:${event.id ?? reservationId}`, amountQepik: 1, rawPayload: event as Record<string, unknown> });
      if (shouldExtendLock) await extendConfirmedReservationLock(reservationId);
    }
    return new NextResponse(null, { status: 204 });
  }

  // 2. Epoint signed callback (`data` + `signature` in form-urlencoded or JSON)
  const contentType = request.headers.get("content-type") ?? "";
  let parsedDataB64 = "";
  let parsedSignatureB64 = "";
  let parsedJsonBody: Record<string, unknown> | null = null;

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(rawBody);
    parsedDataB64 = form.get("data") ?? "";
    parsedSignatureB64 = form.get("signature") ?? "";
  } else {
    try {
      parsedJsonBody = JSON.parse(rawBody) as Record<string, unknown>;
      if (typeof parsedJsonBody?.data === "string" && typeof parsedJsonBody?.signature === "string") {
        parsedDataB64 = parsedJsonBody.data;
        parsedSignatureB64 = parsedJsonBody.signature;
      }
    } catch {
      return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
    }
  }

  if (parsedDataB64 && parsedSignatureB64) {
    const privateKey = process.env.EPOINT_PRIVATE_KEY?.trim() ?? "";
    const epointCheck = verifyEpointWebhook(parsedDataB64, parsedSignatureB64, privateKey);
    if (!epointCheck.ok) {
      return NextResponse.json({ code: "UNAUTHORIZED", message: "Yanlış Epoint webhook imzası.", details: [] }, { status: 401 });
    }
    try {
      const shouldExtendLock = await processVerifiedPayment({ reservationId: epointCheck.reservationId, outcome: epointCheck.outcome, provider: "epoint", providerTransactionId: epointCheck.providerTransactionId, idempotencyKey: `epoint:${epointCheck.providerTransactionId}`, amountQepik: epointCheck.amountQepik, rawPayload: epointCheck.payload });
      if (shouldExtendLock) await extendConfirmedReservationLock(epointCheck.reservationId);
    } catch (error) {
      const status = Number((error as { status?: number })?.status) || 422;
      return NextResponse.json({ code: "PAYMENT_PROCESSING_FAILED", message: error instanceof Error ? error.message : "Ödəniş təsdiqlənmədi.", details: [] }, { status });
    }
    return new NextResponse(null, { status: 204 });
  }

  // 3. Generic HMAC-SHA256 webhook (`X-Signature`)
  // A committed demo key must never authenticate production callbacks.
  if (process.env.NODE_ENV === "production" && !process.env.PAYMENT_WEBHOOK_SECRET?.trim()) {
    return NextResponse.json(
      { code: "WEBHOOK_NOT_CONFIGURED", message: "Webhook secret konfiqurasiya edilməyib.", details: [] },
      { status: 503 },
    );
  }
  const expectedSecret = getWebhookSecret();
  if (!genericSig || !verifyGenericHmacWebhookSignature(rawBody, genericSig, expectedSecret)) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Yanlış webhook imzası.", details: [] }, { status: 401 });
  }

  const reservationId =
    parsedJsonBody && typeof parsedJsonBody.reservationId === "string"
      ? parsedJsonBody.reservationId
      : "";
  const outcome = parsedJsonBody && parsedJsonBody.outcome === "PAID" ? "PAID" : "FAILED";

  if (!reservationId) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "reservationId tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  const amountQepik = Number(parsedJsonBody?.amountQepik);
  const provider = typeof parsedJsonBody?.provider === "string" ? parsedJsonBody.provider : "generic";
  const providerTransactionId = typeof parsedJsonBody?.providerTransactionId === "string" ? parsedJsonBody.providerTransactionId : "";
  const idempotencyKey = typeof parsedJsonBody?.idempotencyKey === "string" ? parsedJsonBody.idempotencyKey : "";
  const currency = typeof parsedJsonBody?.currency === "string" ? parsedJsonBody.currency.toUpperCase() : "";
  if (isPrismaPersistenceEnabled() && outcome === "PAID" && (
    !Number.isSafeInteger(amountQepik) || amountQepik <= 0 ||
    !providerTransactionId || !idempotencyKey || currency !== "AZN"
  )) {
    return NextResponse.json({ code: "BAD_REQUEST", message: "AZN ödəniş məbləği, valyuta və idempotency məlumatları tələb olunur.", details: [] }, { status: 400 });
  }
  try {
    const shouldExtendLock = await processVerifiedPayment({ reservationId, outcome, provider, providerTransactionId: providerTransactionId || reservationId, idempotencyKey: idempotencyKey || `generic:${reservationId}`, amountQepik: Number.isSafeInteger(amountQepik) && amountQepik > 0 ? amountQepik : 1, rawPayload: parsedJsonBody ?? {} });
    if (shouldExtendLock) await extendConfirmedReservationLock(reservationId);
  } catch (error) {
    const status = Number((error as { status?: number })?.status) || 422;
    return NextResponse.json({ code: "PAYMENT_PROCESSING_FAILED", message: error instanceof Error ? error.message : "Ödəniş təsdiqlənmədi.", details: [] }, { status });
  }

  return new NextResponse(null, { status: 204 });
}
