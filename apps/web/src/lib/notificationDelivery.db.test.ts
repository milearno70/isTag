import crypto from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "./prisma";
import { processNotificationDeliveries } from "./notificationDelivery";

const enabled = process.env.ISTAG_DB_INTEGRATION === "true";

describe.skipIf(!enabled)("PostgreSQL SMS worker concurrency", () => {
  const createdUserIds: string[] = [];
  const originalEnv = { ...process.env };
  const userId = () => createdUserIds[createdUserIds.length - 1];

  async function createPendingDelivery() {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const user = await prisma.user.create({
      data: {
        phone: "+99450" + String(crypto.randomInt(1_000_000, 9_999_999)),
        name: "SMS Worker Integration",
        isVerified: true,
      },
    });
    createdUserIds.push(user.id);
    await prisma.notificationPreference.create({
      data: {
        userId: user.id,
        smsEnabled: true,
        smsConsentAt: new Date(),
        smsConsentSource: "integration_test",
      },
    });
    const notification = await prisma.notification.create({
      data: {
        userId: user.id,
        type: "BOOKING_UPDATE",
        title: "Integration booking",
        body: "Your reservation is confirmed.",
      },
    });
    const delivery = await prisma.notificationDelivery.findUnique({
      where: { notificationId_channel: { notificationId: notification.id, channel: "SMS" } },
    });
    expect(delivery).not.toBeNull();
    return delivery!;
  }

  beforeAll(() => {
    process.env.SMS_PROVIDER = "webhook";
    process.env.SMS_WEBHOOK_URL = "https://sms-gateway.example.test/send";
    process.env.SMS_WEBHOOK_TOKEN = "integration-test-token";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    for (const id of createdUserIds) {
      await prisma.notificationDelivery.deleteMany({ where: { notification: { userId: id } } });
      await prisma.notification.deleteMany({ where: { userId: id } });
      await prisma.notificationPreference.deleteMany({ where: { userId: id } });
      await prisma.user.deleteMany({ where: { id } });
    }
    for (const key of ["SMS_PROVIDER", "SMS_WEBHOOK_URL", "SMS_WEBHOOK_TOKEN"]) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    await prisma.$disconnect();
  });

  it("uses SKIP LOCKED so two simultaneous workers cannot claim the same delivery", async () => {
    const delivery = await createPendingDelivery();
    let releaseProvider!: (response: Response) => void;
    const providerResponse = new Promise<Response>((resolve) => { releaseProvider = resolve; });
    const fetchMock = vi.fn(() => providerResponse);
    vi.stubGlobal("fetch", fetchMock);

    const firstWorker = processNotificationDeliveries(1);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const secondWorker = await processNotificationDeliveries(1);
    expect(secondWorker.attempted).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    releaseProvider(new Response(JSON.stringify({ messageId: "single-claim" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const firstResult = await firstWorker;
    expect(firstResult).toMatchObject({ attempted: 1, delivered: 1 });

    const stored = await prisma.notificationDelivery.findUnique({ where: { id: delivery.id } });
    expect(stored).toMatchObject({ status: "DELIVERED", providerMessageId: "single-claim", attempts: 1 });
  });

  it("fences a late response from an expired worker after another worker reclaims the lease", async () => {
    const delivery = await createPendingDelivery();
    let releaseOldProvider!: (response: Response) => void;
    const oldProviderResponse = new Promise<Response>((resolve) => { releaseOldProvider = resolve; });
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => oldProviderResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify({ messageId: "new-worker-wins" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const oldWorker = processNotificationDeliveries(1);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await prisma.notificationDelivery.update({
      where: { id: delivery.id },
      data: { lockedAt: new Date(Date.now() - 6 * 60_000) },
    });

    const newWorker = await processNotificationDeliveries(1);
    expect(newWorker).toMatchObject({ attempted: 1, delivered: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    releaseOldProvider(new Response(JSON.stringify({ messageId: "old-worker-late" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const oldResult = await oldWorker;
    expect(oldResult).toMatchObject({ attempted: 1, delivered: 0, retried: 0, dead: 0 });

    const stored = await prisma.notificationDelivery.findUnique({ where: { id: delivery.id } });
    expect(stored).toMatchObject({
      status: "DELIVERED",
      providerMessageId: "new-worker-wins",
      attempts: 2,
    });
  });
});
