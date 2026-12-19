import { expect, test } from "@playwright/test";

test.use({ storageState: "e2e/.auth/customer.json" });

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

test("customer can create, replay, conflict and cancel a real table reservation", async ({ page }, testInfo) => {
  const response = await page.goto("/reservations");
  expect(response?.status()).toBe(200);

  const future = new Date(Date.now() + (3 + testInfo.retry) * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(future);
  const date = [
    parts.find((part) => part.type === "year")?.value,
    parts.find((part) => part.type === "month")?.value,
    parts.find((part) => part.type === "day")?.value,
  ].join("-");
  const startsAt = new Date(`${date}T19:00:00+04:00`).toISOString();
  const endsAt = new Date(`${date}T20:00:00+04:00`).toISOString();
  const idempotencyKey = `playwright-customer-booking-retry-${testInfo.retry}`;
  const payload = {
    venueId: "00000000-0000-4000-8000-000000000005",
    date,
    startsAt,
    endsAt,
    partySize: 2,
    customerNote: "Automated Playwright reservation test",
  };

  const createReservation = async (key: string, body = payload) => page.evaluate(async ({ key, body }) => {
    const result = await fetch("/api/v1/table-reservations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
    });
    return { status: result.status, body: await result.json() };
  }, { key, body });

  const created = await createReservation(idempotencyKey);
  expect(created.status).toBe(201);
  expect(created.body.status).toBe("CONFIRMED");
  expect(typeof created.body.id).toBe("string");
  expect(typeof created.body.qrToken).toBe("string");

  const replay = await createReservation(idempotencyKey);
  expect(replay.status).toBe(200);
  expect(replay.body.id).toBe(created.body.id);

  const idempotencyConflict = await createReservation(idempotencyKey, { ...payload, partySize: 3 });
  expect(idempotencyConflict.status).toBe(409);
  expect(idempotencyConflict.body.code).toBe("IDEMPOTENCY_CONFLICT");

  const overlappingBooking = await createReservation(`${idempotencyKey}-overlap`);
  expect(overlappingBooking.status).toBe(409);
  expect(overlappingBooking.body.code).toBe("NO_TABLE_AVAILABLE");

  const cancelled = await page.evaluate(async (reservationId) => {
    const result = await fetch(`/api/v1/table-reservations/${reservationId}/cancel`, { method: "POST" });
    return { status: result.status, body: await result.json() };
  }, created.body.id);
  expect(cancelled.status).toBe(200);
  expect(cancelled.body.cancelled).toBe(true);

  const reservations = await page.evaluate(async () => {
    const result = await fetch("/api/v1/table-reservations");
    return { status: result.status, body: await result.json() };
  });
  expect(reservations.status).toBe(200);
  expect(reservations.body.items.some((item: { id: string; status: string }) =>
    item.id === created.body.id && item.status === "CANCELLED",
  )).toBe(true);
});
