import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $queryRaw: vi.fn(),
    notificationDelivery: { updateMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { processNotificationDeliveries } from "@/lib/notificationDelivery";

describe("notification SMS delivery worker", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMS_PROVIDER = "webhook";
    process.env.SMS_WEBHOOK_URL = "https://sms-gateway.example.test/send";
    process.env.SMS_WEBHOOK_TOKEN = "test-webhook-token";
    prismaMock.$queryRaw.mockResolvedValue([]);
    prismaMock.notificationDelivery.updateMany.mockResolvedValue({ count: 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  it("does not claim jobs when the provider is missing or misconfigured", async () => {
    delete process.env.SMS_PROVIDER;
    const noProvider = await processNotificationDeliveries();
    expect(noProvider.skipped).toBe(true);
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();

    process.env.SMS_PROVIDER = "webhook";
    process.env.SMS_WEBHOOK_URL = "http://insecure.example.test/send";
    const invalidWebhook = await processNotificationDeliveries();
    expect(invalidWebhook.skipped).toBe(true);
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });

  it("marks a successful webhook delivery as DELIVERED", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{
      id: "delivery-1",
      notification_id: "notification-1",
      recipient: "+994501112233",
      title: "Booking confirmed",
      body: "Your table is reserved.",
      attempts: 1,
    }]);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ messageId: "provider-message-1" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    const result = await processNotificationDeliveries(10);

    expect(result).toMatchObject({ attempted: 1, delivered: 1, retried: 0, dead: 0, skipped: false });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "Bearer test-webhook-token",
      "Idempotency-Key": "delivery-1",
    });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING" },
      data: expect.objectContaining({
        status: "DELIVERED",
        providerMessageId: "provider-message-1",
        deliveredAt: expect.any(Date),
      }),
    });
  });

  it("schedules retry with a stored provider error for a failed send", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{
      id: "delivery-2",
      notification_id: "notification-2",
      recipient: "+994501112233",
      title: "Booking update",
      body: "Your booking changed.",
      attempts: 2,
    }]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: "gateway unavailable" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    )));

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 0, retried: 1, dead: 0 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-2", status: "PROCESSING" },
      data: expect.objectContaining({
        status: "PENDING",
        lockedAt: null,
        lastError: "SMS_WEBHOOK_503: gateway unavailable",
        availableAt: expect.any(Date),
      }),
    });
  });

  it("moves the fifth failed attempt to DEAD", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{
      id: "delivery-5",
      notification_id: "notification-5",
      recipient: "+994501112233",
      title: "Payment update",
      body: "Payment failed.",
      attempts: 5,
    }]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("provider error", { status: 500 })));

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 0, retried: 0, dead: 1 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-5", status: "PROCESSING" },
      data: expect.objectContaining({
        status: "DEAD",
        lockedAt: null,
        lastError: "SMS_WEBHOOK_500: SMS delivery failed",
      }),
    });
  });
});
