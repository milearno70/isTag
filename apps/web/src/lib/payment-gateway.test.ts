import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  signEpointPayload,
  verifyEpointWebhook,
  verifyGenericHmacWebhookSignature,
  verifyStripeWebhookSignature,
  verifyHostedPaymentStatus,
  createHostedCheckoutSession,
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

  it("verifies Epoint callbacks without requiring a currency field omitted by Epoint", () => {
    const privateKey = "epoint-private-test-key";
    const data = {
      order_id: "booking-epoint-1",
      status: "success",
      amount: "25.50",
      transaction: "epoint-tx-1",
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

    const wrongCurrency = { ...data, currency: "USD" };
    const wrongCurrencyB64 = Buffer.from(JSON.stringify(wrongCurrency), "utf8").toString("base64");
    const wrongCurrencySignature = signEpointPayload(wrongCurrencyB64, privateKey);
    expect(verifyEpointWebhook(wrongCurrencyB64, wrongCurrencySignature, privateKey)).toEqual({ ok: false });

    const missingTransaction = { ...data, transaction: undefined };
    const missingTransactionB64 = Buffer.from(JSON.stringify(missingTransaction), "utf8").toString("base64");
    const missingTransactionSignature = signEpointPayload(missingTransactionB64, privateKey);
    expect(verifyEpointWebhook(missingTransactionB64, missingTransactionSignature, privateKey)).toEqual({ ok: false });
  });
});


  it("persists the Epoint transaction identity and binds the return URL to its attempt", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "epoint");
    vi.stubEnv("EPOINT_PUBLIC_KEY", "epoint-public-test");
    vi.stubEnv("EPOINT_PRIVATE_KEY", "epoint-private-test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success",
      redirect_url: "https://epoint.az/checkout/session-test",
      transaction: "epoint-created-tx",
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const session = await createHostedCheckoutSession({
      reservationId: "booking-1",
      amountQepik: 2550,
      venueName: "Test venue",
      date: "2026-12-22",
      lang: "az",
      origin: "https://istag.example",
      attemptId: "123e4567-e89b-42d3-a456-426614174000",
    });

    expect(session).toMatchObject({
      provider: "epoint",
      mode: "live",
      providerTransactionId: "epoint-created-tx",
      redirectUrl: "https://epoint.az/checkout/session-test",
    });
    const requestBody = String(fetchMock.mock.calls[0][1]?.body);
    const data = new URLSearchParams(requestBody).get("data");
    const decoded = JSON.parse(Buffer.from(data!, "base64").toString("utf8"));
    expect(decoded.currency).toBe("AZN");
    expect(decoded.success_redirect_url).toContain("attempt_id=123e4567-e89b-42d3-a456-426614174000");
  });

describe("hosted payment status verification", () => {
  it("queries Epoint by its transaction identifier and verifies the returned transaction and amount", async () => {
    vi.stubEnv("EPOINT_PUBLIC_KEY", "epoint-public-test");
    vi.stubEnv("EPOINT_PRIVATE_KEY", "epoint-private-test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50", transaction: "epoint-tx-verified",
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(verifyHostedPaymentStatus({
      gateway: "epoint", reservationId: "booking-1", providerTransactionId: "epoint-tx-verified",
    })).resolves.toMatchObject({
      verified: true, amountQepik: 2550, providerTransactionId: "epoint-tx-verified",
    });

    const requestBody = String(fetchMock.mock.calls[0][1]?.body);
    const data = new URLSearchParams(requestBody).get("data");
    const decoded = JSON.parse(Buffer.from(data!, "base64").toString("utf8"));
    expect(decoded).toEqual({ public_key: "epoint-public-test", transaction: "epoint-tx-verified" });
  });

  it("rejects Epoint status responses for another transaction, wrong currency, or no transaction", async () => {
    vi.stubEnv("EPOINT_PUBLIC_KEY", "epoint-public-test");
    vi.stubEnv("EPOINT_PRIVATE_KEY", "epoint-private-test");
    const input = { gateway: "epoint" as const, reservationId: "booking-1", providerTransactionId: "epoint-tx-verified" };

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50", transaction: "different-transaction",
    }), { status: 200 })));
    await expect(verifyHostedPaymentStatus(input)).resolves.toMatchObject({ verified: false, outcome: "FAILED" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50", currency: "USD", transaction: "epoint-tx-verified",
    }), { status: 200 })));
    await expect(verifyHostedPaymentStatus(input)).resolves.toMatchObject({ verified: false, outcome: "FAILED" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "success", amount: "25.50",
    }), { status: 200 })));
    await expect(verifyHostedPaymentStatus(input)).resolves.toMatchObject({ verified: false, outcome: "FAILED" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "server_error", transaction: "epoint-tx-verified",
    }), { status: 200 })));
    await expect(verifyHostedPaymentStatus(input)).resolves.toMatchObject({ verified: false, outcome: "PENDING" });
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
