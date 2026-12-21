import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  signEpointPayload,
  verifyEpointWebhook,
  verifyGenericHmacWebhookSignature,
  verifyStripeWebhookSignature,
  verifyHostedPaymentStatus,
} from "./paymentGateway";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("payment webhook signature verification", () => {
  it("accepts a valid generic HMAC-SHA256 signature and rejects a modified payload", () => {
    const secret = "generic-webhook-test-secret";
    const payload = JSON.stringify({ reservationId: "booking-1", outcome: "PAID" });
    const signature = crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");

    expect(verifyGenericHmacWebhookSignature(payload, signature, secret)).toBe(true);
    expect(verifyGenericHmacWebhookSignature(payload + " ", signature, secret)).toBe(false);
    expect(verifyGenericHmacWebhookSignature(payload, signature, "wrong-secret")).toBe(false);
  });

  it("accepts a fresh Stripe signature and rejects stale or tampered events", () => {
    const secret = "whsec_playwright_test";
    const timestamp = 1_800_000_000;
    const now = timestamp + 30;
    const payload = JSON.stringify({ id: "evt_test_1", type: "checkout.session.completed" });
    const digest = crypto.createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
    const header = `t=${timestamp},v1=${digest}`;

    expect(verifyStripeWebhookSignature(payload, header, secret, now)).toBe(true);
    expect(verifyStripeWebhookSignature(payload + " ", header, secret, now)).toBe(false);
    expect(verifyStripeWebhookSignature(payload, header, secret, timestamp + 301)).toBe(false);
  });

  it("verifies Epoint callback signature and extracts the payment result", () => {
    const privateKey = "epoint-private-test-key";
    const data = {
      order_id: "booking-epoint-1",
      status: "success",
      amount: "25.50",
      currency: "AZN",
      transaction_id: "epoint-tx-1",
    };
    const dataB64 = Buffer.from(JSON.stringify(data), "utf8").toString("base64");
    const signature = signEpointPayload(dataB64, privateKey);

    expect(verifyEpointWebhook(dataB64, signature, privateKey)).toMatchObject({
      ok: true,
      reservationId: "booking-epoint-1",
      outcome: "PAID",
      amountQepik: 2550,
      providerTransactionId: "epoint-tx-1",
    });
    expect(verifyEpointWebhook(dataB64, signature, "wrong-key")).toEqual({ ok: false });

    const missingCurrency = { ...data, currency: undefined };
    const missingCurrencyB64 = Buffer.from(JSON.stringify(missingCurrency), "utf8").toString("base64");
    const missingCurrencySignature = signEpointPayload(missingCurrencyB64, privateKey);
    expect(verifyEpointWebhook(missingCurrencyB64, missingCurrencySignature, privateKey)).toEqual({ ok: false });

    const missingCurrency = { ...data, currency: undefined };
    const missingCurrencyB64 = Buffer.from(JSON.stringify(missingCurrency), "utf8").toString("base64");
    const missingCurrencySignature = signEpointPayload(missingCurrencyB64, privateKey);
    expect(verifyEpointWebhook(missingCurrencyB64, missingCurrencySignature, privateKey)).toEqual({ ok: false });
  });
});

describe("hosted payment status verification", () => {
  it("requires AZN and a real Epoint transaction identifier", async () => {
    vi.stubEnv("EPOINT_PUBLIC_KEY", "epoint-public-test");
    vi.stubEnv("EPOINT_PRIVATE_KEY", "epoint-private-test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50", currency: "AZN", transaction_id: "epoint-tx-verified",
    }), { status: 200 })));

    await expect(verifyHostedPaymentStatus({ gateway: "epoint", reservationId: "booking-1" }))
      .resolves.toMatchObject({ verified: true, amountQepik: 2550, providerTransactionId: "epoint-tx-verified" });
  });

  it("rejects Epoint status responses without explicit currency or transaction ID", async () => {
    vi.stubEnv("EPOINT_PUBLIC_KEY", "epoint-public-test");
    vi.stubEnv("EPOINT_PRIVATE_KEY", "epoint-private-test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50", transaction_id: "epoint-tx-no-currency",
    }), { status: 200 })));

    await expect(verifyHostedPaymentStatus({ gateway: "epoint", reservationId: "booking-1" }))
      .resolves.toMatchObject({ verified: false, outcome: "FAILED" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50", currency: "AZN",
    }), { status: 200 })));
    await expect(verifyHostedPaymentStatus({ gateway: "epoint", reservationId: "booking-1" }))
      .resolves.toMatchObject({ verified: false, outcome: "FAILED" });
  });

  it("requires Stripe PaymentIntent identity for return verification", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_istag");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      payment_status: "paid", currency: "azn", metadata: { reservationId: "booking-1" },
      amount_total: 2550, payment_intent: "pi_return_1",
    }), { status: 200 })));

    await expect(verifyHostedPaymentStatus({ gateway: "stripe", reservationId: "booking-1", sessionId: "cs_test_1" }))
      .resolves.toMatchObject({ verified: true, amountQepik: 2550, providerTransactionId: "pi_return_1" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      payment_status: "paid", currency: "azn", metadata: { reservationId: "booking-1" }, amount_total: 2550,
    }), { status: 200 })));
    await expect(verifyHostedPaymentStatus({ gateway: "stripe", reservationId: "booking-1", sessionId: "cs_test_1" }))
      .resolves.toMatchObject({ verified: false, outcome: "FAILED" });
  });
});
