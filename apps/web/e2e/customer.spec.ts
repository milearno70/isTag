import { expect, test } from "@playwright/test";

test.use({ storageState: "apps/web/e2e/.auth/customer.json" });

test("customer can browse the venue catalogue and is denied partner/admin APIs", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.locator("body")).not.toContainText("Internal Server Error");

  const catalogue = await page.evaluate(async () => {
    const response = await fetch("/api/v1/venues?page=1&pageSize=5");
    return { status: response.status, body: await response.json() };
  });
  expect(catalogue.status).toBe(200);
  expect(Array.isArray(catalogue.body.items)).toBe(true);
  expect(catalogue.body.items.length).toBeGreaterThan(0);

  const partnerStatus = await page.evaluate(async () => (await fetch("/api/v1/partner/venues")).status);
  const adminStatus = await page.evaluate(async () => (await fetch("/api/v1/admin/venues")).status);
  expect(partnerStatus).toBe(403);
  expect(adminStatus).toBe(403);
});

test("customer reservation pages render without a server error", async ({ page }) => {
  const response = await page.goto("/reservations");
  expect(response?.status()).toBe(200);
  await expect(page.locator("body")).not.toContainText("Application error");
});
