import { expect, test } from "@playwright/test";
import { createE2ePrismaClient } from "./db";

test.use({ storageState: "e2e/.auth/admin.json" });

test("admin can inspect delivery metrics and audit a deliberate DEAD-letter replay", async ({ page }) => {
  const db = createE2ePrismaClient();
  const customerPhone = "+994501998877";
  let notificationId: string | null = null;
  let deliveryId: string | null = null;

  try {
    await page.goto("/");
    const customer = await db.user.upsert({
      where: { phone: customerPhone },
      update: { isVerified: false, role: "CUSTOMER" },
      create: { phone: customerPhone, name: "Delivery Monitor E2E", isVerified: false, role: "CUSTOMER" },
      select: { id: true },
    });
    const notification = await db.notification.create({
      data: {
        userId: customer.id,
        type: "BOOKING_UPDATE",
        title: "Admin delivery monitor E2E",
        body: "Disposable fixture for the delivery monitor test.",
      },
    });
    notificationId = notification.id;
    const delivery = await db.notificationDelivery.create({
      data: {
        notificationId: notification.id,
        channel: "SMS",
        recipient: customerPhone,
        status: "DEAD",
        attempts: 5,
        lastError: "TEST_PROVIDER_FAILURE",
      },
    });
    deliveryId = delivery.id;

    const listing = await page.evaluate(async () => {
      const response = await fetch("/api/v1/admin/notification-deliveries?status=DEAD&page=1&pageSize=10");
      return { status: response.status, body: await response.json() };
    });
    expect(listing.status).toBe(200);
    expect(listing.body.counts.DEAD).toBeGreaterThanOrEqual(1);
    const listed = listing.body.items.find((item: { id: string }) => item.id === delivery.id);
    expect(listed).toBeTruthy();
    expect(listed.recipient).toBe("••••••8877");
    expect(listed.lastError).toBe("TEST_PROVIDER_FAILURE");

    const missingAcknowledgement = await page.evaluate(async (id) => {
      const response = await fetch("/api/v1/admin/notification-deliveries/" + id + "/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Operator verified the test fixture." }),
      });
      return { status: response.status, body: await response.json() };
    }, delivery.id);
    expect(missingAcknowledgement.status).toBe(422);
    expect(missingAcknowledgement.body.code).toBe("DUPLICATE_RISK_ACK_REQUIRED");

    const replay = await page.evaluate(async (id) => {
      const response = await fetch("/api/v1/admin/notification-deliveries/" + id + "/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "Operator verified provider configuration and approved controlled replay.",
          acknowledgePossibleDuplicate: true,
        }),
      });
      return { status: response.status, body: await response.json() };
    }, delivery.id);
    expect(replay.status).toBe(202);
    expect(replay.body.status).toBe("PENDING");

    const updated = await db.notificationDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
    expect(updated.status).toBe("PENDING");
    expect(updated.attempts).toBe(0);
    expect(updated.lastError).toBeNull();

    const audit = await db.notificationDeliveryAudit.findMany({ where: { deliveryId: delivery.id } });
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe("MANUAL_REPLAY");
    expect(audit[0].previousStatus).toBe("DEAD");
    expect(audit[0].previousAttempts).toBe(5);
    expect(audit[0].reason).toContain("Operator verified");
  } finally {
    if (deliveryId) {
      await db.notificationDeliveryAudit.deleteMany({ where: { deliveryId } });
      await db.notificationDelivery.deleteMany({ where: { id: deliveryId } });
    }
    if (notificationId) await db.notification.deleteMany({ where: { id: notificationId } });
    await db.user.deleteMany({ where: { phone: customerPhone } });
    await db.$disconnect();
  }
});
