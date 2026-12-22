import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $queryRaw: vi.fn(),
    notificationDelivery: { updateMany: vi.fn() },
  },
}));

vi.mock("./prisma", () => ({ prisma: prismaMock }));

import { processNotificationDeliveries } from "./notificationDelivery";

describe("notification SMS delivery worker", () => {
  const originalEnv = { ...process.env };
  const claimedAt = new Date("2026-12-21T12:00:00.000Z");

  const claimed = (overrides: Record<string, unknown> = {}) => ({
    id: "delivery-1",
    notification_id: "notification-1",
    recipient: "+994501112233",
    title: "Booking confirmed",
    body: "Your table is reserved.",
    attempts: 1,
    locked_at: claimedAt,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMS_PROVIDER = "twilio_verify";
    process.env.SMS_NOTIFICATION_PROVIDER = "webhook";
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
    delete process.env.SMS_NOTIFICATION_PROVIDER;
    const noProvider = await processNotificationDeliveries();
    expect(noProvider.skipped).toBe(true);
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();

    process.env.SMS_PROVIDER = "webhook";
    process.env.SMS_WEBHOOK_URL = "http://insecure.example.test/send";
    const invalidWebhook = await processNotificationDeliveries();
    expect(invalidWebhook.skipped).toBe(true);
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });

  it("sends transactional SMS with an alphanumeric Twilio sender ID", async () => {
    process.env.SMS_NOTIFICATION_PROVIDER = "twilio";
    process.env.TWILIO_ACCOUNT_SID = "AC00000000000000000000000000000000";
    process.env.TWILIO_AUTH_TOKEN = "test-auth-token";
    process.env.TWILIO_SENDER_ID = "ISTAG";
    delete process.env.TWILIO_FROM_NUMBER;
    prismaMock.$queryRaw.mockResolvedValue([claimed()]);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ sid: "SM123" }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries(10);

    expect(result).toMatchObject({ attempted: 1, delivered: 1, retried: 0, dead: 0, skipped: false });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URLSearchParams(String(init.body)).get("From")).toBe("ISTAG");
  });

  it("marks a successful webhook delivery as DELIVERED and fences updates by lease", async () => {
    prismaMock.$queryRaw.mockResolvedValue([claimed()]);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ messageId: "provider-message-1" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries(10);

    expect(result).toMatchObject({ attempted: 1, delivered: 1, retried: 0, dead: 0, skipped: false });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "Bearer test-webhook-token",
      "Idempotency-Key": "delivery-1",
    });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: claimedAt },
      data: expect.objectContaining({
        status: "DELIVERED",
        providerMessageId: "provider-message-1",
        deliveredAt: expect.any(Date),
      }),
    });
  });

  it("retries a provider timeout without marking the delivery terminal", async () => {
    prismaMock.$queryRaw.mockResolvedValue([claimed()]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(
      new DOMException("The operation timed out", "TimeoutError"),
    ));
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 0, retried: 1, dead: 0 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: claimedAt },
      data: expect.objectContaining({
        status: "PENDING",
        lockedAt: null,
        lastError: "The operation timed out",
        availableAt: expect.any(Date),
      }),
    });
  });

  it("dead-letters a permanent provider 4xx response without wasting retries", async () => {
    prismaMock.$queryRaw.mockResolvedValue([claimed()]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: "invalid recipient" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    )));
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 0, retried: 0, dead: 1 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: claimedAt },
      data: expect.objectContaining({
        status: "DEAD",
        lockedAt: null,
        lastError: "SMS_WEBHOOK_400: invalid recipient",
      }),
    });
  });

  it("retries a rate-limit 429 response", async () => {
    prismaMock.$queryRaw.mockResolvedValue([claimed()]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: "rate limited" }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    )));
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, retried: 1, dead: 0 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: claimedAt },
      data: expect.objectContaining({
        status: "PENDING",
        lastError: "SMS_WEBHOOK_429: rate limited",
      }),
    });
  });

  it("reclaims an expired PROCESSING lease and uses the newly claimed lease for completion", async () => {
    const reclaimedAt = new Date("2026-12-21T12:06:00.000Z");
    prismaMock.$queryRaw.mockResolvedValue([claimed({
      attempts: 2,
      locked_at: reclaimedAt,
    })]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ messageId: "reclaimed-message" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )));
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 1, retried: 0, dead: 0 });
    expect(prismaMock.$queryRaw.mock.calls[0][0].join(" ")).toContain(
      "d.locked_at <= CURRENT_TIMESTAMP - INTERVAL '5 minutes'",
    );
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: reclaimedAt },
      data: expect.objectContaining({ status: "DELIVERED" }),
    });
  });

  it("does not let a stale worker overwrite a delivery reclaimed by another worker", async () => {
    prismaMock.$queryRaw.mockResolvedValue([claimed({ locked_at: claimedAt })]);
    // The lease changed while the provider request was in flight, so the
    // conditional update affects zero rows. The old worker must not count success.
    prismaMock.notificationDelivery.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 0 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ messageId: "late-old-worker-message" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )));

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 0, retried: 0, dead: 0 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: claimedAt },
      data: expect.objectContaining({ status: "DELIVERED" }),
    });
  });

  it("moves the fifth failed attempt to DEAD", async () => {
    prismaMock.$queryRaw.mockResolvedValue([claimed({ attempts: 5 })]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("provider error", { status: 500 })));
    prismaMock.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await processNotificationDeliveries();

    expect(result).toMatchObject({ attempted: 1, delivered: 0, retried: 0, dead: 1 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "delivery-1", status: "PROCESSING", lockedAt: claimedAt },
      data: expect.objectContaining({
        status: "DEAD",
        lockedAt: null,
        lastError: "SMS_WEBHOOK_500: SMS delivery failed",
      }),
    });
  });
});
