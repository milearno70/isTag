import { expect, test } from "@playwright/test";

test.use({ storageState: "apps/web/e2e/.auth/admin.json" });

test("admin can open the dashboard and read venues, payments and refunds", async ({ page }) => {
  const response = await page.goto("/admin");
  expect(response?.status()).toBe(200);
  await expect(page.locator("body")).not.toContainText("Internal Server Error");

  const result = await page.evaluate(async () => {
    const [venues, payments, refunds] = await Promise.all([
      fetch("/api/v1/admin/venues"),
      fetch("/api/v1/admin/payments"),
      fetch("/api/v1/admin/refunds"),
    ]);
    return {
      statuses: [venues.status, payments.status, refunds.status],
      bodies: await Promise.all([venues.json(), payments.json(), refunds.json()]),
    };
  });
  expect(result.statuses).toEqual([200, 200, 200]);
  for (const body of result.bodies) {
    expect(body).toHaveProperty("items");
    expect(Array.isArray(body.items)).toBe(true);
  }
});

test("admin session is recognized by the application", async ({ page }) => {
  await page.goto("/admin");
  const me = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/me");
    return { status: response.status, body: await response.json() };
  });
  expect(me.status).toBe(200);
  expect(me.body.role).toBe("ADMIN");
});
