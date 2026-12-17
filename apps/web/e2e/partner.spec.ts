import { expect, test } from "@playwright/test";

test.use({ storageState: "apps/web/e2e/.auth/partner.json" });

test("restaurant partner can open the partner dashboard and read owned venues", async ({ page }) => {
  const response = await page.goto("/partner");
  expect(response?.status()).toBe(200);
  await expect(page.locator("body")).not.toContainText("Internal Server Error");

  const venues = await page.evaluate(async () => {
    const response = await fetch("/api/v1/partner/venues");
    return { status: response.status, body: await response.json() };
  });
  expect(venues.status).toBe(200);
  expect(Array.isArray(venues.body)).toBe(true);
  expect(venues.body.length).toBeGreaterThan(0);
});

test("partner cannot access admin payment or refund operations", async ({ page }) => {
  await page.goto("/partner");
  const statuses = await page.evaluate(async () => {
    const payments = await fetch("/api/v1/admin/payments");
    const refunds = await fetch("/api/v1/admin/refunds");
    return [payments.status, refunds.status];
  });
  expect(statuses).toEqual([403, 403]);
});
