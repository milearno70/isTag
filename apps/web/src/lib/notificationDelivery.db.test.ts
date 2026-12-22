import crypto from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "./prisma";
import { processNotificationDeliveries } from "./notificationDelivery";

const enabled = process.env.ISTAG_DB_INTEGRATION === "true";

describe.skipIf(!enabled)("PostgreSQL SMS worker concurrency", () => {
  const createdUserIds: string[] = [];
  const originalEnv = { ...process.env };
  async function createPendingDelivery() {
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
    process.env.SMS_PROVIDER = "twilio_verify";
    process.env.SMS_NOTIFICATION_PROVIDER = "webhook";
    process.env.SMS_WEBHOOK_URL = "https://sms-gateway.example.test/send";
    process.env.SMS_WEBHOOK_TOKEN = "integration-test-token";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    for (const id of createdUserIds) {
      await prisma.notification.deleteMany({ where: { userId: id } });
      await prisma.notificationPreference.deleteMany({ where: { userId: id } });
      await prisma.user.deleteMany({ where: { id } });
    }
    for (const key of ["SMS_PROVIDER", "SMS_NOTIFICATION_PROVIDER", "SMS_WEBHOOK_URL", "SMS_WEBHOOK_TOKEN"]) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    await prisma.$disconnect();
  });

  it("cancels pending and expired-lease work when consent is revoked or the phone is unverified", async () => {
    const optedOutDelivery = await createPendingDelivery();
    await prisma.notificationDelivery.update({
      where: { id: optedOutDelivery.id },
      data: { status: "PROCESSING", attempts: 1, lockedAt: new Date(Date.now() - 6 * 60_000) },
    });
    const optedOutNotification = await prisma.notification.findUniqueOrThrow({
      where: { id: optedOutDelivery.notificationId },
      select: { userId: true },
    });
    await prisma.notificationPreference.update({
      where: { userId: optedOutNotification.userId },
      data: { smsEnabled: false, smsConsentAt: null, smsConsentSource: null },
    });

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const optedOutResult = await processNotificationDeliveries(10);
    expect(optedOutResult).toMatchObject({ attempted: 0, delivered: 0, retried: 0, dead: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    const cancelled = await prisma.notificationDelivery.findUnique({ where: { id: optedOutDelivery.id } });
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      lastError: "RECIPIENT_OPTED_OUT_OR_UNVERIFIED",
    });

    const unverifiedDelivery = await createPendingDelivery();
    const unverifiedNotification = await prisma.notification.findUniqueOrThrow({
      where: { id: unverifiedDelivery.notificationId },
      select: { userId: true },
    });
    await prisma.user.update({ where: { id: unverifiedNotification.userId }, data: { isVerified: false } });
    const unverifiedResult = await processNotificationDeliveries(10);
    expect(unverifiedResult.attempted).toBe(0);
    const unverifiedCancelled = await prisma.notificationDelivery.findUnique({ where: { id: unverifiedDelivery.id } });
    expect(unverifiedCancelled).toMatchObject({
      status: "CANCELLED",
      lastError: "RECIPIENT_OPTED_OUT_OR_UNVERIFIED",
    });

    const missingPreferenceDelivery = await createPendingDelivery();
    const missingPreferenceNotification = await prisma.notification.findUniqueOrThrow({
      where: { id: missingPreferenceDelivery.notificationId },
      select: { userId: true },
    });
    await prisma.notificationPreference.delete({ where: { userId: missingPreferenceNotification.userId } });
    const missingPreferenceResult = await processNotificationDeliveries(10);
    expect(missingPreferenceResult.attempted).toBe(0);
    const missingPreferenceCancelled = await prisma.notificationDelivery.findUnique({
      where: { id: missingPreferenceDelivery.id },
    });
    expect(missingPreferenceCancelled).toMatchObject({
      status: "CANCELLED",
      lastError: "RECIPIENT_OPTED_OUT_OR_UNVERIFIED",
    });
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
