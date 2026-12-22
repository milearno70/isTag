import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export type PaymentProviderType = "epoint" | "stripe" | "sandbox";

export interface PaymentGatewayConfig {
  mode: "live" | "sandbox";
  provider: PaymentProviderType;
}

function timingSafeHexOrStrEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getPaymentGatewayStatus(): PaymentGatewayConfig {
  const explicit = process.env.PAYMENT_PROVIDER?.trim().toLowerCase();
  const hasEpoint = Boolean(process.env.EPOINT_PUBLIC_KEY?.trim() && process.env.EPOINT_PRIVATE_KEY?.trim());
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim());

  if (process.env.NODE_ENV === "production") {
    if (explicit === "sandbox") {
      throw new Error("Sandbox payment gateway is forbidden in production.");
    }
    if (explicit === "epoint" && hasEpoint) return { mode: "live", provider: "epoint" };
    if (explicit === "stripe" && hasStripe) return { mode: "live", provider: "stripe" };
    throw new Error("Production requires an explicitly configured live PAYMENT_PROVIDER and its credentials.");
  }

  if (explicit === "sandbox") return { mode: "sandbox", provider: "sandbox" };
  if ((explicit === "epoint" || !explicit) && hasEpoint) return { mode: "live", provider: "epoint" };
  if ((explicit === "stripe" || !explicit) && hasStripe) return { mode: "live", provider: "stripe" };
  return { mode: "sandbox", provider: "sandbox" };
}

export function resolveSafeAppOrigin(request: NextRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    let parsed: URL;
    try {
      parsed = new URL(configured);
    } catch {
      throw new Error("APP_URL must be a valid absolute URL.");
    }
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      (process.env.NODE_ENV === "production" && parsed.protocol !== "https:")
    ) {
      throw new Error("APP_URL must be a trusted origin; production requires HTTPS.");
    }
    return parsed.origin;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("APP_URL must be configured in production; forwarded host headers are not trusted.");
  }

  // In development use the framework request URL, never user-controlled forwarded-host headers.
  return new URL(request.url).origin;
}

function isAllowedGatewayRedirect(rawUrl: string, provider: "epoint" | "stripe"): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (provider === "epoint") {
      return host === "epoint.az" || host.endsWith(".epoint.az");
    }
    return host === "checkout.stripe.com" || host.endsWith(".stripe.com");
  } catch {
    return false;
  }
}

export function signEpointPayload(dataB64: string, privateKey: string): string {
  return Buffer.from(
    crypto.createHash("sha1").update(`${privateKey}${dataB64}${privateKey}`).digest(),
  ).toString("base64");
}

export function verifyEpointWebhook(
  dataB64: string,
  signatureB64: string,
  privateKey: string,
): { ok: true; reservationId: string; outcome: "PAID" | "FAILED"; amountQepik: number; providerTransactionId: string; payload: Record<string, unknown> } | { ok: false } {
  if (!dataB64 || !signatureB64 || !privateKey) return { ok: false };
  const expectedSig = signEpointPayload(dataB64, privateKey);
  if (!timingSafeHexOrStrEqual(signatureB64, expectedSig)) {
    return { ok: false };
  }
  try {
    const decoded = JSON.parse(Buffer.from(dataB64, "base64").toString("utf8")) as {
      order_id?: string;
      status?: string;
      amount?: number | string;
      transaction?: string | number;
      transaction_id?: string | number;
      currency?: string;
    };
    const amountAzn = Number(decoded.amount);
    if (!decoded.order_id || typeof decoded.order_id !== "string" || (decoded.status === "success" && (!Number.isFinite(amountAzn) || amountAzn <= 0 || (decoded.currency && decoded.currency.toUpperCase() !== "AZN")))) {
      return { ok: false };
    }
    const rawTransactionId = decoded.transaction_id ?? decoded.transaction;
    if (decoded.status === "success" && (rawTransactionId === undefined || rawTransactionId === null || String(rawTransactionId).trim() === "")) return { ok: false };
    const transactionId = String(rawTransactionId ?? decoded.order_id);
    return {
      ok: true,
      reservationId: decoded.order_id,
      outcome: decoded.status === "success" ? "PAID" : "FAILED",
      amountQepik: Number.isFinite(amountAzn) && amountAzn > 0 ? Math.round(amountAzn * 100) : 0,
      providerTransactionId: transactionId,
      payload: decoded as Record<string, unknown>,
    };
  } catch {
    return { ok: false };
  }
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string,
  webhookSecret: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!rawBody || !sigHeader || !webhookSecret) return false;

  const parts = sigHeader.split(",").map((part) => part.trim());
  let timestamp = "";
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=", 2);
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }

  const parsedTs = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(parsedTs) || Math.abs(nowEpochSeconds - parsedTs) > 300 || signatures.length === 0) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");

  return signatures.some((sig) => timingSafeHexOrStrEqual(sig, expected));
}

export function verifyGenericHmacWebhookSignature(
  rawBody: string,
  sigHeader: string,
  secret: string,
): boolean {
  if (!sigHeader || !secret) return false;
  const cleaned = sigHeader.startsWith("sha256=") ? sigHeader.slice(7) : sigHeader;
  const expectedHmac = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return /^[a-f0-9]{64}$/i.test(cleaned) && timingSafeHexOrStrEqual(cleaned.toLowerCase(), expectedHmac);
}

export async function createHostedCheckoutSession(input: {
  reservationId: string;
  amountQepik: number;
  venueName: string;
  date: string;
  lang: "az" | "en" | "ru";
  origin: string;
  attemptId?: string;
}): Promise<
  | { provider: "sandbox"; mode: "sandbox"; redirectUrl: null }
  | { provider: "epoint"; mode: "live"; redirectUrl: string; providerTransactionId: string }
  | { provider: "stripe"; mode: "live"; redirectUrl: string }
> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(input.reservationId) ||
      !Number.isSafeInteger(input.amountQepik) || input.amountQepik <= 0) {
    throw new Error("Invalid checkout reservation or amount.");
  }
  const gateway = getPaymentGatewayStatus();
  if (gateway.mode === "sandbox") {
    return { provider: "sandbox", mode: "sandbox", redirectUrl: null };
  }

  if (gateway.provider === "epoint") {
    const publicKey = process.env.EPOINT_PUBLIC_KEY!.trim();
    const privateKey = process.env.EPOINT_PRIVATE_KEY!.trim();
    if (!input.attemptId) throw new Error("Epoint payment attempt identifier is required.");
    const amountAzn = Number((Math.max(1, input.amountQepik) / 100).toFixed(2));
    const safeLang = input.lang === "en" || input.lang === "ru" ? input.lang : "az";

    const payload = {
      public_key: publicKey,
      amount: amountAzn,
      currency: "AZN",
      language: safeLang,
      order_id: input.reservationId,
      description: `İS-TAG Deposit: ${input.venueName} (${input.date})`.slice(0, 120),
      success_redirect_url: `${input.origin}/payment/${encodeURIComponent(input.reservationId)}?gateway=epoint&status=success&attempt_id=${encodeURIComponent(input.attemptId)}`,
      error_redirect_url: `${input.origin}/payment/${encodeURIComponent(input.reservationId)}?gateway=epoint&status=error&attempt_id=${encodeURIComponent(input.attemptId)}`,
    };

    const dataB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
    const signature = signEpointPayload(dataB64, privateKey);

    const res = await fetch("https://epoint.az/api/1/request", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: dataB64, signature }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    const json = (await res.json().catch(() => null)) as {
      status?: string;
      redirect_url?: string;
      message?: string;
      transaction?: string | number;
    } | null;

    if (!res.ok || json?.status !== "success" || !json.redirect_url || json.transaction === undefined || json.transaction === null || String(json.transaction).trim() === "" || !isAllowedGatewayRedirect(json.redirect_url, "epoint")) {
      throw new Error(json?.message ?? "Epoint ödəniş sessiyası yaradıla bilmədi.");
    }

    return { provider: "epoint", mode: "live", redirectUrl: json.redirect_url, providerTransactionId: String(json.transaction) };
  }

  // Stripe Checkout
  const secretKey = process.env.STRIPE_SECRET_KEY!.trim();
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set(
    "success_url",
    `${input.origin}/payment/${encodeURIComponent(input.reservationId)}?gateway=stripe&session_id={CHECKOUT_SESSION_ID}`,
  );
  params.set(
    "cancel_url",
    `${input.origin}/payment/${encodeURIComponent(input.reservationId)}?gateway=stripe&status=cancelled`,
  );
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", "azn");
  params.set("line_items[0][price_data][unit_amount]", String(Math.max(1, Math.round(input.amountQepik))));
  params.set(
    "line_items[0][price_data][product_data][name]",
    `${input.venueName} — Beh ödənişi (${input.date})`.slice(0, 120),
  );
  params.set("metadata[reservationId]", input.reservationId);

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      // Reuse one Checkout Session per reservation after a timeout or duplicate request.
      "Idempotency-Key": `istag-checkout:${input.reservationId}`,
    },
    body: params.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  const json = (await res.json().catch(() => null)) as {
    url?: string;
    error?: { message?: string };
  } | null;

  if (!res.ok || !json?.url || !isAllowedGatewayRedirect(json.url, "stripe")) {
    throw new Error(json?.error?.message ?? "Stripe ödəniş sessiyası yaradıla bilmədi.");
  }

  return { provider: "stripe", mode: "live", redirectUrl: json.url };
}

export async function createStripeRefund(input: {
  paymentIntentId: string;
  amountQepik: number;
  idempotencyKey: string;
  refundId: string;
}): Promise<{ id: string; status: "succeeded" | "pending" | "failed" | "canceled" }> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not configured.");
  if (!input.paymentIntentId.trim() || !Number.isSafeInteger(input.amountQepik) || input.amountQepik <= 0) {
    throw new Error("Invalid Stripe refund parameters.");
  }

  const params = new URLSearchParams({
    payment_intent: input.paymentIntentId,
    amount: String(input.amountQepik),
    "metadata[istag_refund_id]": input.refundId,
  });
  const response = await fetch("https://api.stripe.com/v1/refunds", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": input.idempotencyKey,
    },
    body: params.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => null)) as {
    id?: string;
    status?: string;
    error?: { message?: string };
  } | null;
  if (!response.ok || !payload?.id) {
    throw new Error(payload?.error?.message ?? `Stripe refund request failed (HTTP ${response.status}).`);
  }
  if (payload.status !== "succeeded" && payload.status !== "pending" && payload.status !== "failed" && payload.status !== "canceled") {
    throw new Error("Stripe returned an unsupported refund status.");
  }
  return { id: payload.id, status: payload.status };
}

export async function getStripeRefundStatus(refundId: string): Promise<{
  id: string;
  status: "succeeded" | "pending" | "failed" | "canceled";
}> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not configured.");
  if (!/^re_[A-Za-z0-9]+$/.test(refundId)) throw new Error("Invalid Stripe refund identifier.");

  const response = await fetch(`https://api.stripe.com/v1/refunds/${encodeURIComponent(refundId)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${secretKey}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => null)) as {
    id?: string;
    status?: string;
    error?: { message?: string };
  } | null;
  if (!response.ok || !payload?.id) {
    throw new Error(payload?.error?.message ?? `Stripe refund lookup failed (HTTP ${response.status}).`);
  }
  if (payload.status !== "succeeded" && payload.status !== "pending" && payload.status !== "failed" && payload.status !== "canceled") {
    throw new Error("Stripe returned an unsupported refund status.");
  }
  return { id: payload.id, status: payload.status };
}

export async function verifyHostedPaymentStatus(input: {
  gateway: "epoint" | "stripe";
  reservationId: string;
  sessionId?: string;
  providerTransactionId?: string;
}): Promise<{ verified: boolean; outcome: "PAID" | "FAILED" | "PENDING"; amountQepik?: number; providerTransactionId?: string; rawPayload?: Record<string, unknown> }> {
  if (input.gateway === "epoint") {
    const publicKey = process.env.EPOINT_PUBLIC_KEY?.trim();
    const privateKey = process.env.EPOINT_PRIVATE_KEY?.trim();
    if (!publicKey || !privateKey || !input.providerTransactionId) return { verified: false, outcome: "FAILED" };

    const dataB64 = Buffer.from(
      JSON.stringify({ public_key: publicKey, transaction: input.providerTransactionId }),
      "utf8",
    ).toString("base64");
    const signature = signEpointPayload(dataB64, privateKey);

    const res = await fetch("https://epoint.az/api/1/get-status", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: dataB64, signature }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);

    if (!res || !res.ok) return { verified: false, outcome: "FAILED" };
    const json = (await res.json().catch(() => null)) as { status?: string; amount?: number | string; transaction?: string | number; currency?: string } | null;
    const amountAzn = Number(json?.amount);
    const transactionId = json?.transaction === undefined || json?.transaction === null ? "" : String(json.transaction);
    if (json?.status === "new" || json?.status === "server_error") return { verified: false, outcome: "PENDING" };
    const paid = json?.status === "success" &&
      (!json.currency || json.currency.toLowerCase() === "azn") &&
      transactionId === input.providerTransactionId;
    if (paid && (!Number.isFinite(amountAzn) || amountAzn <= 0)) return { verified: false, outcome: "FAILED" };
    return { verified: paid, outcome: paid ? "PAID" : "FAILED", ...(paid ? { amountQepik: Math.round(amountAzn * 100), providerTransactionId: transactionId, rawPayload: json as Record<string, unknown> } : {}) };
  }

  // Stripe session lookup
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey || !input.sessionId) return { verified: false, outcome: "FAILED" };

  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(input.sessionId)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${secretKey}` },
      cache: "no-store",
    },
  ).catch(() => null);

  if (!res || !res.ok) return { verified: false, outcome: "FAILED" };
  const json = (await res.json().catch(() => null)) as {
    payment_status?: string;
    amount_total?: number;
    payment_intent?: string | { id?: string };
    currency?: string;
    metadata?: { reservationId?: string };
  } | null;

  const paid =
    json?.payment_status === "paid" &&
    json?.currency?.toLowerCase() === "azn" &&
    json?.metadata?.reservationId === input.reservationId &&
    Number.isSafeInteger(json?.amount_total) && (json?.amount_total ?? 0) > 0;
  const intent = json?.payment_intent;
  const providerTransactionId = typeof intent === "string" ? intent : intent?.id;
  const validPaidSession = paid && Boolean(providerTransactionId?.trim());
  return { verified: validPaidSession, outcome: validPaidSession ? "PAID" : "FAILED", ...(validPaidSession ? { amountQepik: json!.amount_total!, providerTransactionId: providerTransactionId!, rawPayload: json as Record<string, unknown> } : {}) };
}
