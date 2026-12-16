import { NextRequest, NextResponse } from "next/server";
import { applyPaymentWebhook, getReservationLockContext, getWebhookSecret } from "@/lib/mockStore";
import {
  verifyEpointWebhook,
  verifyGenericHmacWebhookSignature,
  verifyStripeWebhookSignature,
} from "@/lib/paymentGateway";
import { extendReservationLock } from "@/lib/redisState";

async function extendConfirmedReservationLock(reservationId: string, outcome: "PAID" | "FAILED") {
  if (outcome !== "PAID") return;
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
      type?: string;
      data?: { object?: { metadata?: { reservationId?: string }; payment_status?: string } };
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
      event.type === "checkout.session.completed" && event.data?.object?.payment_status === "paid"
        ? "PAID"
        : event.type === "checkout.session.async_payment_failed"
          ? "FAILED"
          : null;

    if (!outcome) {
      return new NextResponse(null, { status: 204 });
    }

    const result = applyPaymentWebhook(getWebhookSecret(), reservationId, outcome);
    if (result.status !== 204 && result.status !== 404) {
      return NextResponse.json({ code: "ERROR", message: result.message, details: [] }, { status: result.status });
    }
    await extendConfirmedReservationLock(reservationId, outcome);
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
    const result = applyPaymentWebhook(getWebhookSecret(), epointCheck.reservationId, epointCheck.outcome);
    if (result.status !== 204) {
      return NextResponse.json(
        { code: result.status === 401 ? "UNAUTHORIZED" : "NOT_FOUND", message: result.message, details: [] },
        { status: result.status },
      );
    }
    await extendConfirmedReservationLock(epointCheck.reservationId, epointCheck.outcome);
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

  const result = applyPaymentWebhook(expectedSecret, reservationId, outcome);
  if (result.status !== 204) {
    return NextResponse.json(
      { code: result.status === 401 ? "UNAUTHORIZED" : "NOT_FOUND", message: result.message, details: [] },
      { status: result.status },
    );
  }

  await extendConfirmedReservationLock(reservationId, outcome);

  return new NextResponse(null, { status: 204 });
}
