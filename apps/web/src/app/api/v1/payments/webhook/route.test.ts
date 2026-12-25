import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  isPrismaPersistenceEnabled: vi.fn(() => true),
  confirmPrismaPayment: vi.fn(),
  paymentAttemptUpdateMany: vi.fn(),
  applyPaymentWebhook: vi.fn(),
  verifyGenericHmacWebhookSignature: vi.fn((raw: string, signature: string) => signature === "test-signature"),
  verifyStripeWebhookSignature: vi.fn(() => false),
  verifyEpointWebhook: vi.fn((): { ok: true; reservationId: string; outcome: "PAID" | "FAILED"; amountQepik: number; providerTransactionId: string; payload: Record<string, unknown> } | { ok: false } => ({ ok: false })),
  extendReservationLock: vi.fn(),
  getReservationLockContext: vi.fn(() => ({ hallId: "hall-1", date: "2026-12-22", token: "lock-token" })),
}));

vi.mock("@/lib/prisma", () => ({
  isPrismaPersistenceEnabled: mocks.isPrismaPersistenceEnabled,
  prisma: { paymentAttempt: { updateMany: mocks.paymentAttemptUpdateMany } },
}));

vi.mock("@/lib/prismaRepository", () => ({
  confirmPrismaPayment: mocks.confirmPrismaPayment,
}));

vi.mock("@/lib/mockStore", () => ({
  applyPaymentWebhook: mocks.applyPaymentWebhook,
  getReservationLockContext: mocks.getReservationLockContext,
  getWebhookSecret: vi.fn(() => "test-secret"),
}));

vi.mock("@/lib/paymentGateway", () => ({
  verifyGenericHmacWebhookSignature: mocks.verifyGenericHmacWebhookSignature,
  verifyStripeWebhookSignature: mocks.verifyStripeWebhookSignature,
  verifyEpointWebhook: mocks.verifyEpointWebhook,
}));

vi.mock("@/lib/redisState", () => ({
  extendReservationLock: mocks.extendReservationLock,
}));

import { POST } from "./route";

function webhookRequest(payload: Record<string, unknown>, signature = "test-signature") {
  const rawBody = JSON.stringify({ currency: "AZN", ...payload });
  return new NextRequest("http://localhost/api/v1/payments/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Signature": signature,
    },
    body: rawBody,
  });
}

describe("POST /api/v1/payments/webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isPrismaPersistenceEnabled.mockReturnValue(true);
    mocks.confirmPrismaPayment.mockResolvedValue({ booking_status: "CONFIRMED" });
    mocks.paymentAttemptUpdateMany.mockResolvedValue({ count: 1 });
    mocks.applyPaymentWebhook.mockReturnValue({ status: 204 });
  });

  it("marks a signed Epoint decline as FAILED without confirming a payment", async () => {
    mocks.verifyEpointWebhook.mockReturnValue({
      ok: true,
      reservationId: "reservation-epoint",
      outcome: "FAILED",
      amountQepik: 0,
      providerTransactionId: "epoint-tx-declined",
      payload: { status: "failed" },
    });
    const response = await POST(new NextRequest("http://localhost/api/v1/payments/webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: "signed-data", signature: "valid-signature" }),
    }));

    expect(response.status).toBe(204);
    expect(mocks.confirmPrismaPayment).not.toHaveBeenCalled();
    expect(mocks.paymentAttemptUpdateMany).toHaveBeenCalledWith({
      where: {
        bookingId: "reservation-epoint",
        provider: "epoint",
        providerTxId: "epoint-tx-declined",
        status: { in: ["CREATED", "PENDING"] },
      },
      data: { status: "FAILED" },
    });
  });

  it("marks an Epoint attempt VERIFIED after the signed payment is persisted", async () => {
    mocks.verifyEpointWebhook.mockReturnValue({
      ok: true,
      reservationId: "reservation-epoint",
      outcome: "PAID",
      amountQepik: 2500,
      providerTransactionId: "epoint-tx-paid",
      payload: { status: "success", amount: "25.00" },
    });
    const response = await POST(new NextRequest("http://localhost/api/v1/payments/webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: "signed-data", signature: "valid-signature" }),
    }));

    expect(response.status).toBe(204);
    expect(mocks.confirmPrismaPayment).toHaveBeenCalledWith(expect.objectContaining({
      reservationId: "reservation-epoint",
      provider: "epoint",
      providerTransactionId: "epoint-tx-paid",
      amountQepik: 2500,
    }));
    expect(mocks.paymentAttemptUpdateMany).toHaveBeenCalledWith({
      where: {
        bookingId: "reservation-epoint",
        provider: "epoint",
        providerTxId: "epoint-tx-paid",
        status: { in: ["CREATED", "PENDING"] },
      },
      data: { status: "VERIFIED" },
    });
  });

  it("rejects an invalid signature before processing the payment", async () => {
    const response = await POST(webhookRequest({
      reservationId: "reservation-1",
      outcome: "PAID",
      amountQepik: 2500,
      currency: "AZN",
      provider: "sandbox",
      providerTransactionId: "tx-1",
      idempotencyKey: "evt-1",
    }, "invalid"));

    expect(response.status).toBe(401);
    expect(mocks.confirmPrismaPayment).not.toHaveBeenCalled();
  });

  it("passes verified payment data and a stable idempotency key to persistence", async () => {
    const response = await POST(webhookRequest({
      reservationId: "reservation-1",
      outcome: "PAID",
      amountQepik: 2500,
      provider: "sandbox",
      providerTransactionId: "tx-1",
      idempotencyKey: "provider-event-1",
    }));

    expect(response.status).toBe(204);
    expect(mocks.extendReservationLock).toHaveBeenCalledTimes(1);
    expect(mocks.confirmPrismaPayment).toHaveBeenCalledWith(expect.objectContaining({
      reservationId: "reservation-1",
      outcome: "PAID",
      provider: "sandbox",
      providerTransactionId: "tx-1",
      idempotencyKey: "provider-event-1",
      amountQepik: 2500,
    }));
  });

  it("reuses the same provider event idempotency key when a webhook is redelivered", async () => {
    const payload = {
      reservationId: "reservation-1",
      outcome: "PAID",
      amountQepik: 2500,
      provider: "sandbox",
      providerTransactionId: "tx-1",
      idempotencyKey: "provider-event-duplicate",
    };

    const first = await POST(webhookRequest(payload));
    const retry = await POST(webhookRequest(payload));

    expect(first.status).toBe(204);
    expect(retry.status).toBe(204);
    expect(mocks.confirmPrismaPayment).toHaveBeenCalledTimes(2);
    const firstKey = mocks.confirmPrismaPayment.mock.calls[0][0].idempotencyKey;
    const retryKey = mocks.confirmPrismaPayment.mock.calls[1][0].idempotencyKey;
    expect(retryKey).toBe(firstKey);
  });

  it("does not extend the Redis reservation lock when a late payment is refunded", async () => {
    mocks.confirmPrismaPayment.mockResolvedValue({ booking_status: "EXPIRED" });
    const response = await POST(webhookRequest({
      reservationId: "reservation-late",
      outcome: "PAID",
      amountQepik: 2500,
      provider: "sandbox",
      providerTransactionId: "tx-late",
      idempotencyKey: "provider-event-late",
    }));

    expect(response.status).toBe(204);
    expect(mocks.extendReservationLock).not.toHaveBeenCalled();
  });

  it("uses the provider transaction ID as the stable Stripe idempotency identity", async () => {
    mocks.verifyStripeWebhookSignature.mockReturnValue(true);
    const payload = {
      id: "evt-1",
      type: "checkout.session.completed",
      data: { object: {
        metadata: { reservationId: "reservation-1" },
        payment_status: "paid",
        amount_total: 2500,
        currency: "azn",
        payment_intent: "pi_123",
      } },
    };
    const response = await POST(new NextRequest("http://localhost/api/v1/payments/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": "test-stripe-signature" },
      body: JSON.stringify(payload),
    }));

    expect(response.status).toBe(204);
    expect(mocks.confirmPrismaPayment).toHaveBeenCalledWith(expect.objectContaining({
      provider: "stripe",
      providerTransactionId: "pi_123",
      idempotencyKey: "stripe:pi_123",
    }));
  });

  it("confirms delayed Stripe async payment success events", async () => {
    mocks.verifyStripeWebhookSignature.mockReturnValue(true);
    const payload = {
      id: "evt-async-success",
      type: "checkout.session.async_payment_succeeded",
      data: { object: {
        metadata: { reservationId: "reservation-async" },
        payment_status: "paid",
        amount_total: 4200,
        currency: "azn",
        payment_intent: "pi_async_123",
      } },
    };
    const response = await POST(new NextRequest("http://localhost/api/v1/payments/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": "test-stripe-signature" },
      body: JSON.stringify(payload),
    }));

    expect(response.status).toBe(204);
    expect(mocks.confirmPrismaPayment).toHaveBeenCalledWith(expect.objectContaining({
      reservationId: "reservation-async",
      outcome: "PAID",
      provider: "stripe",
      providerTransactionId: "pi_async_123",
      idempotencyKey: "stripe:pi_async_123",
      amountQepik: 4200,
    }));
  });

  it("rejects a Stripe success callback with a non-AZN currency", async () => {
    mocks.verifyStripeWebhookSignature.mockReturnValue(true);
    const payload = {
      id: "evt-currency",
      type: "checkout.session.completed",
      data: { object: {
        metadata: { reservationId: "reservation-1" },
        payment_status: "paid",
        amount_total: 2500,
        currency: "usd",
        payment_intent: "pi-currency",
      } },
    };
    const response = await POST(new NextRequest("http://localhost/api/v1/payments/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": "test-stripe-signature" },
      body: JSON.stringify(payload),
    }));

    expect(response.status).toBe(400);
    expect(mocks.confirmPrismaPayment).not.toHaveBeenCalled();
  });

  it("rejects a generic HMAC payment callback with a non-AZN currency", async () => {
    const response = await POST(webhookRequest({
      reservationId: "reservation-1",
      outcome: "PAID",
      amountQepik: 2500,
      currency: "USD",
      provider: "generic",
      providerTransactionId: "tx-usd",
      idempotencyKey: "provider-event-usd",
    }));

    expect(response.status).toBe(400);
    expect(mocks.confirmPrismaPayment).not.toHaveBeenCalled();
  });

  it("rejects a paid event without an integer amount or provider transaction id", async () => {
    const response = await POST(webhookRequest({
      reservationId: "reservation-1",
      outcome: "PAID",
      amountQepik: 0,
      provider: "sandbox",
      providerTransactionId: "",
      idempotencyKey: "",
    }));

    expect(response.status).toBe(400);
    expect(mocks.confirmPrismaPayment).not.toHaveBeenCalled();
  });
});
