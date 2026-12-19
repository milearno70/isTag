import { expect, test } from "@playwright/test";

test.use({ storageState: "e2e/.auth/admin.json" });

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


test("admin verifies a pending venue and invalid rejection is rejected", async ({ page }) => {
  const venueId = "00000000-0000-4000-8000-000000000006";
  await page.goto("/admin");

  const invalidReject = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/admin/venues/${venueId}/verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "REJECT", reason: "   " }),
    });
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(invalidReject.status).toBe(400);

  const approved = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/admin/venues/${venueId}/verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "APPROVE" }),
    });
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect([200, 409]).toContain(approved.status);
  if (approved.status === 200) expect(approved.body.status).toBe("APPROVED");

  const listed = await page.evaluate(async () => {
    const response = await fetch("/api/v1/admin/venues?status=APPROVED");
    return { status: response.status, body: await response.json() };
  });
  expect(listed.status).toBe(200);
  expect(listed.body.items.some((venue: { id: string }) => venue.id === venueId)).toBe(true);
});
