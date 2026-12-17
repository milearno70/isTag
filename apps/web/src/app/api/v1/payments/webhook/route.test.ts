import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  isPrismaPersistenceEnabled: vi.fn(() => true),
  confirmPrismaPayment: vi.fn(),
  applyPaymentWebhook: vi.fn(),
  verifyGenericHmacWebhookSignature: vi.fn((raw: string, signature: string) => signature === "test-signature"),
  verifyStripeWebhookSignature: vi.fn(() => false),
  verifyEpointWebhook: vi.fn(() => ({ ok: false as const })),
  extendReservationLock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  isPrismaPersistenceEnabled: mocks.isPrismaPersistenceEnabled,
}));

vi.mock("@/lib/prismaRepository", () => ({
  confirmPrismaPayment: mocks.confirmPrismaPayment,
}));

vi.mock("@/lib/mockStore", () => ({
  applyPaymentWebhook: mocks.applyPaymentWebhook,
  getReservationLockContext: vi.fn(() => null),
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
  const rawBody = JSON.stringify(payload);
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
    mocks.confirmPrismaPayment.mockResolvedValue({ status: 204 });
    mocks.applyPaymentWebhook.mockReturnValue({ status: 204 });
  });

  it("rejects an invalid signature before processing the payment", async () => {
    const response = await POST(webhookRequest({
      reservationId: "reservation-1",
      outcome: "PAID",
      amountQepik: 2500,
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
