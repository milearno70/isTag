import { expect, test } from "@playwright/test";
import { createE2ePrismaClient } from "./db";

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

  const modifiedDateValue = new Date(future.getTime() + 24 * 60 * 60 * 1000);
  const modifiedParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(modifiedDateValue);
  const modifiedDate = [modifiedParts.find((part) => part.type === "year")?.value, modifiedParts.find((part) => part.type === "month")?.value, modifiedParts.find((part) => part.type === "day")?.value].join("-");
  const modified = await page.evaluate(async ({ reservationId, date, startTime, endTime }) => {
    const response = await fetch(`/api/v1/table-reservations/${reservationId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, startTime, endTime, partySize: 3 }),
    });
    return { status: response.status, body: await response.json() };
  }, { reservationId: created.body.id, date: modifiedDate, startTime: "19:00", endTime: "20:00" });
  expect(modified.status).toBe(200);
  expect(modified.body.partySize).toBe(3);

  const cancelled = await page.evaluate(async (reservationId) => {
    const result = await fetch(`/api/v1/table-reservations/${reservationId}/cancel`, { method: "POST" });
    return { status: result.status, body: await result.json() };
  }, created.body.id);
  expect(cancelled.status).toBe(200);
  expect(cancelled.body.cancelled).toBe(true);

  const secondDateValue = new Date(future.getTime() + 3 * 24 * 60 * 60 * 1000);
  const secondDateParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(secondDateValue);
  const secondDate = [secondDateParts.find((part) => part.type === "year")?.value, secondDateParts.find((part) => part.type === "month")?.value, secondDateParts.find((part) => part.type === "day")?.value].join("-");
  const secondBooking = await createReservation(`${idempotencyKey}-second`, {
    ...payload,
    date: secondDate,
    startsAt: new Date(`${secondDate}T19:00:00+04:00`).toISOString(),
    endsAt: new Date(`${secondDate}T20:00:00+04:00`).toISOString(),
    partySize: 2,
  });
  expect(secondBooking.status).toBe(201);

  const firstPage = await page.evaluate(async ({ from, to }) => {
    const params = new URLSearchParams({ from, to, pageSize: "1" });
    const response = await fetch(`/api/v1/table-reservations?${params}`);
    return { status: response.status, body: await response.json() };
  }, { from: modifiedDate, to: secondDate });
  expect(firstPage.status).toBe(200);
  expect(firstPage.body.items).toHaveLength(1);
  expect(firstPage.body.items[0].id).toBe(secondBooking.body.id);
  expect(firstPage.body.hasMore).toBe(true);
  expect(firstPage.body.nextCursor).toBeTruthy();

  const secondPage = await page.evaluate(async ({ from, to, cursor }) => {
    const params = new URLSearchParams({ from, to, pageSize: "1", cursor });
    const response = await fetch(`/api/v1/table-reservations?${params}`);
    return { status: response.status, body: await response.json() };
  }, { from: modifiedDate, to: secondDate, cursor: firstPage.body.nextCursor });
  expect(secondPage.status).toBe(200);
  expect(secondPage.body.items).toHaveLength(1);
  expect(secondPage.body.items[0].id).toBe(created.body.id);
  expect(new Set([firstPage.body.items[0].id, secondPage.body.items[0].id]).size).toBe(2);
  expect(secondPage.body.hasMore).toBe(false);

  const filtered = await page.evaluate(async ({ date, startsAfter, startsBefore }) => {
    const params = new URLSearchParams({ from: date, to: date, status: "CANCELLED", partySize: "3", startsAfter, startsBefore });
    const response = await fetch(`/api/v1/table-reservations?${params}`);
    return { status: response.status, body: await response.json() };
  }, {
    date: modifiedDate,
    startsAfter: new Date(`${modifiedDate}T18:00:00+04:00`).toISOString(),
    startsBefore: new Date(`${modifiedDate}T20:00:00+04:00`).toISOString(),
  });
  expect(filtered.status).toBe(200);
  expect(filtered.body.items.map((item: { id: string }) => item.id)).toContain(created.body.id);

  const invalidFilter = await page.evaluate(async () => (await fetch("/api/v1/table-reservations?partySize=99")).status);
  expect(invalidFilter).toBe(400);

  const reservations = await page.evaluate(async () => {
    const result = await fetch("/api/v1/table-reservations");
    return { status: result.status, body: await result.json() };
  });
  expect(reservations.status).toBe(200);
  expect(reservations.body.items.some((item: { id: string; status: string }) =>
    item.id === created.body.id && item.status === "CANCELLED",
  )).toBe(true);
});


test("concurrent identical table reservation requests replay the winning reservation", async ({ page }, testInfo) => {
  await page.goto("/reservations");

  const future = new Date(Date.now() + (11 + testInfo.retry) * 24 * 60 * 60 * 1000);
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
  const idempotencyKey = `playwright-concurrent-booking-${testInfo.retry}-${Date.now()}`;
  const payload = {
    venueId: "00000000-0000-4000-8000-000000000005",
    date,
    startsAt,
    endsAt,
    partySize: 2,
    customerNote: "Concurrent idempotency regression test",
  };

  const create = () => page.evaluate(async ({ key, body }) => {
    const response = await fetch("/api/v1/table-reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }, { key: idempotencyKey, body: payload });

  const [first, second] = await Promise.all([create(), create()]);
  expect([first.status, second.status].sort()).toEqual([200, 201]);
  expect(first.body.id).toBe(second.body.id);

  const created = first.status === 201 ? first : second;
  const replay = first.status === 200 ? first : second;
  expect(created.body.status).toBe("CONFIRMED");
  expect(typeof created.body.qrToken).toBe("string");
  expect(replay.body.qrTokenRequired).toBe(true);

  const cancelled = await page.evaluate(async (reservationId) => {
    const response = await fetch(`/api/v1/table-reservations/${reservationId}/cancel`, { method: "POST" });
    return { status: response.status, body: await response.json() };
  }, created.body.id);
  expect(cancelled.status).toBe(200);
  expect(cancelled.body.cancelled).toBe(true);
});


test("table availability reflects overlapping PostgreSQL reservations", async ({ page }, testInfo) => {
  await page.goto("/reservations");
  const future = new Date(Date.now() + (24 + testInfo.retry) * 24 * 60 * 60 * 1000);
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
  const venueId = "00000000-0000-4000-8000-000000000005";
  const startsAt = new Date(`${date}T19:00:00+04:00`).toISOString();
  const endsAt = new Date(`${date}T21:00:00+04:00`).toISOString();

  const readAvailability = () => page.evaluate(async ({ venueId, date }) => {
    const query = new URLSearchParams({ date, partySize: "2", durationMinutes: "120" });
    const response = await fetch(`/api/v1/venues/${venueId}/table-availability?${query}`);
    return { status: response.status, body: await response.json() };
  }, { venueId, date });

  const before = await readAvailability();
  expect(before.status).toBe(200);
  const beforeSlot = before.body.slots.find((slot: { time: string }) => slot.time === "19:00");
  expect(beforeSlot?.available).toBe(true);
  expect(beforeSlot?.availableTables).toBe(1);

  const key = `playwright-availability-${testInfo.retry}-${Date.now()}`;
  const created = await page.evaluate(async ({ key, payload }) => {
    const response = await fetch("/api/v1/table-reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(payload),
    });
    return { status: response.status, body: await response.json() };
  }, {
    key,
    payload: { venueId, date, startsAt, endsAt, partySize: 2, customerNote: "Availability regression test" },
  });
  expect(created.status).toBe(201);

  const after = await readAvailability();
  expect(after.status).toBe(200);
  const afterSlot = after.body.slots.find((slot: { time: string }) => slot.time === "19:00");
  expect(afterSlot?.available).toBe(false);
  expect(afterSlot?.availableTables).toBe(0);

  const cancelled = await page.evaluate(async (id) => {
    const response = await fetch(`/api/v1/table-reservations/${id}/cancel`, { method: "POST" });
    return { status: response.status, body: await response.json() };
  }, created.body.id);
  expect(cancelled.status).toBe(200);
});


test("concurrent waitlist joins deduplicate and customers can leave", async ({ page }, testInfo) => {
  await page.goto("/waitlist");
  const future = new Date(Date.now() + (19 + testInfo.retry) * 24 * 60 * 60 * 1000);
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
  const payload = {
    venueId: "00000000-0000-4000-8000-000000000005",
    date,
    startsAt,
    endsAt,
    partySize: 2,
  };

  const join = () => page.evaluate(async (body) => {
    const response = await fetch("/api/v1/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }, payload);

  const [first, second] = await Promise.all([join(), join()]);
  expect([first.status, second.status].sort()).toEqual([200, 201]);
  expect(first.body.id).toBe(second.body.id);
  const entryId = first.body.id as string;

  const cancelled = await page.evaluate(async (id) => {
    const response = await fetch(`/api/v1/waitlist/${id}/cancel`, { method: "POST" });
    return { status: response.status, body: await response.json() };
  }, entryId);
  expect(cancelled.status).toBe(200);
  expect(cancelled.body.cancelled).toBe(true);

  const replayCancel = await page.evaluate(async (id) => {
    const response = await fetch(`/api/v1/waitlist/${id}/cancel`, { method: "POST" });
    return { status: response.status, body: await response.json() };
  }, entryId);
  expect(replayCancel.status).toBe(200);

  const mine = await page.evaluate(async () => {
    const response = await fetch("/api/v1/waitlist");
    return { status: response.status, body: await response.json() };
  });
  expect(mine.status).toBe(200);
  expect(mine.body.items.some((item: { id: string; status: string }) =>
    item.id === entryId && item.status === "CANCELLED",
  )).toBe(true);
});


test("customer cancellation of an offered waitlist entry atomically releases its table hold", async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    storageState: "e2e/.auth/waitlist-customer.json",
  });
  const page = await context.newPage();
  const db = createE2ePrismaClient();
  const venueId = "00000000-0000-4000-8000-000000000005";
  const future = new Date(Date.now() + (15 + testInfo.retry) * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(future);
  const date = [
    parts.find((part) => part.type === "year")?.value,
    parts.find((part) => part.type === "month")?.value,
    parts.find((part) => part.type === "day")?.value,
  ].join("-");
  const reservationDate = new Date(`${date}T00:00:00.000Z`);
  const startsAt = new Date(`${date}T19:00:00+04:00`);
  const endsAt = new Date(`${date}T20:00:00+04:00`);
  let entryId: string | null = null;
  let reservationId: string | null = null;

  try {
    const [customer, table] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { phone: "+994501112233" }, select: { id: true } }),
      db.restaurantTable.findFirst({
        where: { venueId, isActive: true, capacity: { gte: 2 }, minCapacity: { lte: 2 } },
        orderBy: [{ capacity: "asc" }, { id: "asc" }],
        select: { id: true },
      }),
    ]);
    expect(table).not.toBeNull();

    const stale = await db.waitlistEntry.findMany({
      where: { venueId, reservationDate, userId: customer.id },
      select: { id: true },
    });
    if (stale.length) {
      await db.tableReservation.deleteMany({
        where: { idempotencyKey: { in: stale.map((entry) => `waitlist:${entry.id}`) } },
      });
      await db.waitlistEntry.deleteMany({ where: { id: { in: stale.map((entry) => entry.id) } } });
    }

    const entry = await db.waitlistEntry.create({
      data: {
        userId: customer.id, venueId, offeredTableId: table!.id, reservationDate,
        requestedStart: startsAt, requestedEnd: endsAt, partySize: 2,
        status: "OFFERED", offerExpiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    entryId = entry.id;
    const reservation = await db.tableReservation.create({
      data: {
        bookingCode: `IST-WC-${entry.id.slice(0, 8).toUpperCase()}`,
        userId: customer.id, venueId, tableId: table!.id, reservationDate,
        startsAt, endsAt, partySize: 2, status: "HELD",
        expiresAt: new Date(Date.now() + 10 * 60_000), idempotencyKey: `waitlist:${entry.id}`,
      },
    });
    reservationId = reservation.id;

    await page.goto("/waitlist");
    const cancelled = await page.evaluate(async (id) => {
      const response = await fetch(`/api/v1/waitlist/${id}/cancel`, { method: "POST" });
      return { status: response.status, body: await response.json() };
    }, entry.id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.cancelled).toBe(true);

    const [finalEntry, finalReservation] = await Promise.all([
      db.waitlistEntry.findUniqueOrThrow({ where: { id: entry.id } }),
      db.tableReservation.findUniqueOrThrow({ where: { id: reservation.id } }),
    ]);
    expect(finalEntry.status).toBe("CANCELLED");
    expect(finalEntry.offeredTableId).toBeNull();
    expect(finalEntry.offerExpiresAt).toBeNull();
    expect(finalReservation.status).toBe("CANCELLED");
    expect(finalReservation.expiresAt).toBeNull();
  } finally {
    if (reservationId) await db.tableReservation.deleteMany({ where: { id: reservationId } });
    if (entryId) await db.waitlistEntry.deleteMany({ where: { id: entryId } });
    await context.close();
    await db.$disconnect();
  }
});


test("customer waitlist offer is created after partner cancellation and can be accepted", async ({ page, browser }, testInfo) => {
  const venueId = "00000000-0000-4000-8000-000000000005";
  const future = new Date(Date.now() + (7 + testInfo.retry) * 24 * 60 * 60 * 1000);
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
  const key = `playwright-waitlist-booking-${testInfo.retry}-${Date.now()}`;
  const payload = { venueId, date, startsAt, endsAt, partySize: 2, customerNote: "Waitlist lifecycle E2E" };

  const waitlistContext = await browser.newContext({ baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000", storageState: "e2e/.auth/waitlist-customer.json" });
  const partnerContext = await browser.newContext({ baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000", storageState: "e2e/.auth/partner.json" });
  try {
    await page.goto("/");
    const booking = await page.evaluate(async ({ key, payload }) => {
      const response = await fetch("/api/v1/table-reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify(payload),
      });
      return { status: response.status, body: await response.json() };
    }, { key, payload });
    expect(booking.status).toBe(201);
    expect(booking.body.status).toBe("CONFIRMED");

    const waitlistPage = await waitlistContext.newPage();
    await waitlistPage.goto("/");
    const joined = await waitlistPage.evaluate(async (payload) => {
      const response = await fetch("/api/v1/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return { status: response.status, body: await response.json() };
    }, payload);
    expect(joined.status).toBe(201);
    expect(joined.body.status).toBe("WAITING");

    const partnerPage = await partnerContext.newPage();
    await partnerPage.goto("/");
    const cancelled = await partnerPage.evaluate(async (reservationId) => {
      const response = await fetch(`/api/v1/partner/table-reservations/${reservationId}/cancel`, { method: "POST" });
      return { status: response.status, body: await response.json() };
    }, booking.body.id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.waitlistOfferCreated).toBe(true);

    const accepted = await waitlistPage.evaluate(async (waitlistId) => {
      const response = await fetch(`/api/v1/waitlist/${waitlistId}/accept`, { method: "POST" });
      return { status: response.status, body: await response.json() };
    }, joined.body.id);
    expect(accepted.status).toBe(200);
    expect(accepted.body.accepted).toBe(true);
    expect(typeof accepted.body.qrToken).toBe("string");

    const mine = await waitlistPage.evaluate(async () => {
      const response = await fetch("/api/v1/waitlist");
      return { status: response.status, body: await response.json() };
    });
    expect(mine.status).toBe(200);
    expect(mine.body.items.some((item: { id: string; status: string }) =>
      item.id === joined.body.id && item.status === "ACCEPTED",
    )).toBe(true);
  } finally {
    await waitlistContext.close();
    await partnerContext.close();
  }
});

test("logout revokes the persisted session", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    storageState: "e2e/.auth/logout-customer.json",
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const result = await page.evaluate(async () => {
      const logout = await fetch("/api/v1/auth/logout", { method: "POST" });
      const me = await fetch("/api/v1/auth/me");
      return { logout: logout.status, me: me.status };
    });
    expect(result.logout).toBe(204);
    expect(result.me).toBe(401);
  } finally {
    await context.close();
  }
});


test("OTP request and verification enforce Redis resend and attempt limits", async ({ browser }, testInfo) => {
  const context = await browser.newContext({ baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000" });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const phone = `+99450111998${testInfo.retry}`;
    const requestOtp = async () => page.evaluate(async (phone) => {
      const response = await fetch("/api/v1/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      return { status: response.status, body: await response.json() };
    }, phone);

    const requested = await requestOtp();
    expect(requested.status).toBe(202);
    expect(requested.body.provider).toBe("sandbox");

    const throttled = await requestOtp();
    expect(throttled.status).toBe(429);
    expect(throttled.body.code).toBe("TOO_MANY_REQUESTS");

    const verifyWrongCode = async () => page.evaluate(async (phone) => {
      const response = await fetch("/api/v1/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code: "000000" }),
      });
      return { status: response.status, body: await response.json() };
    }, phone);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const invalid = await verifyWrongCode();
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe("INVALID_OTP");
    }

    const locked = await verifyWrongCode();
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe("TOO_MANY_ATTEMPTS");
  } finally {
    await context.close();
  }
});


test("expired waitlist offer is promoted once to the oldest compatible waiter under concurrent maintenance", async ({ page }) => {
  const db = createE2ePrismaClient();
  const venueId = "00000000-0000-4000-8000-000000000005";
  const tableId = "00000000-0000-4000-8300-000000000005";
  const future = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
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
  const reservationDate = new Date(`${date}T00:00:00.000Z`);
  const startsAt = new Date(`${date}T19:00:00+04:00`);
  const endsAt = new Date(`${date}T20:00:00+04:00`);
  const expiredAt = new Date(Date.now() - 60_000);

  try {
    const [originalUser, firstWaiter, secondWaiter] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { phone: "+994501112233" }, select: { id: true } }),
      db.user.findUniqueOrThrow({ where: { phone: "+994501234567" }, select: { id: true } }),
      db.user.findUniqueOrThrow({ where: { phone: "+994501112244" }, select: { id: true } }),
    ]);
    const fixtureUserIds = [originalUser.id, firstWaiter.id, secondWaiter.id];
    const staleEntries = await db.waitlistEntry.findMany({
      where: { venueId, reservationDate, userId: { in: fixtureUserIds } },
      select: { id: true },
    });
    if (staleEntries.length) {
      await db.tableReservation.deleteMany({
        where: { idempotencyKey: { in: staleEntries.map((entry) => `waitlist:${entry.id}`) } },
      });
      await db.waitlistEntry.deleteMany({ where: { id: { in: staleEntries.map((entry) => entry.id) } } });
    }

    const expiredEntry = await db.waitlistEntry.create({
      data: {
        userId: originalUser.id,
        venueId,
        offeredTableId: tableId,
        reservationDate,
        requestedStart: startsAt,
        requestedEnd: endsAt,
        partySize: 2,
        status: "OFFERED",
        offerExpiresAt: expiredAt,
      },
    });
    const firstEntry = await db.waitlistEntry.create({
      data: {
        userId: firstWaiter.id,
        venueId,
        reservationDate,
        requestedStart: startsAt,
        requestedEnd: endsAt,
        partySize: 2,
        status: "WAITING",
        createdAt: new Date(Date.now() - 2_000),
      },
    });
    const secondEntry = await db.waitlistEntry.create({
      data: {
        userId: secondWaiter.id,
        venueId,
        reservationDate,
        requestedStart: startsAt,
        requestedEnd: endsAt,
        partySize: 2,
        status: "WAITING",
        createdAt: new Date(Date.now() - 1_000),
      },
    });
    await db.tableReservation.create({
      data: {
        bookingCode: `IST-WL-${expiredEntry.id.slice(0, 8).toUpperCase()}`,
        userId: originalUser.id,
        venueId,
        tableId,
        reservationDate,
        startsAt,
        endsAt,
        partySize: 2,
        status: "EXPIRED",
        expiresAt: null,
        idempotencyKey: `waitlist:${expiredEntry.id}`,
      },
    });
    const competingReservation = await db.tableReservation.create({
      data: {
        bookingCode: `IST-CF-${expiredEntry.id.slice(0, 8).toUpperCase()}`,
        userId: originalUser.id,
        venueId,
        tableId,
        reservationDate,
        startsAt,
        endsAt,
        partySize: 2,
        status: "CONFIRMED",
        idempotencyKey: `waitlist-conflict:${expiredEntry.id}`,
      },
    });

    await page.goto("/");
    const secret = process.env.CRON_SECRET;
    expect(secret).toBeTruthy();
    const firstPass = await page.evaluate(async (cronSecret) => {
      const response = await fetch("/api/v1/internal/maintenance", {
        method: "POST",
        headers: { Authorization: `Bearer ${cronSecret}` },
      });
      return { status: response.status, body: await response.json() };
    }, secret!);
    expect(firstPass.status).toBe(200);
    const pendingAfterConflict = await db.waitlistEntry.findUniqueOrThrow({ where: { id: expiredEntry.id } });
    expect(pendingAfterConflict.status).toBe("OFFERED");
    expect(pendingAfterConflict.offeredTableId).toBe(tableId);
    expect(await db.tableReservation.findUnique({ where: { idempotencyKey: `waitlist:${firstEntry.id}` } })).toBeNull();

    await db.tableReservation.update({
      where: { id: competingReservation.id },
      data: { status: "CANCELLED" },
    });
    const responses = await page.evaluate(async (cronSecret) => {
      const call = async () => {
        const response = await fetch("/api/v1/internal/maintenance", {
          method: "POST",
          headers: { Authorization: `Bearer ${cronSecret}` },
        });
        return { status: response.status, body: await response.json() };
      };
      return Promise.all([call(), call()]);
    }, secret!);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const [expiredAfter, firstAfter, secondAfter, promotedReservation, oldReservation] = await Promise.all([
      db.waitlistEntry.findUniqueOrThrow({ where: { id: expiredEntry.id } }),
      db.waitlistEntry.findUniqueOrThrow({ where: { id: firstEntry.id } }),
      db.waitlistEntry.findUniqueOrThrow({ where: { id: secondEntry.id } }),
      db.tableReservation.findUnique({ where: { idempotencyKey: `waitlist:${firstEntry.id}` } }),
      db.tableReservation.findUniqueOrThrow({ where: { idempotencyKey: `waitlist:${expiredEntry.id}` } }),
    ]);

    expect(expiredAfter.status).toBe("EXPIRED");
    expect(oldReservation.status).toBe("EXPIRED");
    expect(firstAfter.status).toBe("OFFERED");
    expect(firstAfter.offeredTableId).toBe(tableId);
    expect(firstAfter.offerExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(secondAfter.status).toBe("WAITING");
    expect(promotedReservation?.status).toBe("HELD");
    expect(promotedReservation?.tableId).toBe(tableId);

    const createdForWaiters = await db.tableReservation.count({
      where: { idempotencyKey: { in: [`waitlist:${firstEntry.id}`, `waitlist:${secondEntry.id}`] } },
    });
    expect(createdForWaiters).toBe(1);
    await db.tableReservation.delete({ where: { id: competingReservation.id } });
  } finally {
    await db.$disconnect();
  }
});


test("waitlist acceptance racing maintenance expiry leaves one valid owner of the table offer", async ({ browser }, testInfo) => {
  const db = createE2ePrismaClient();
  const venueId = "00000000-0000-4000-8000-000000000005";
  const waitlistContext = await browser.newContext({
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    storageState: "e2e/.auth/waitlist-customer.json",
  });
  const page = await waitlistContext.newPage();
  const future = new Date(Date.now() + (21 + testInfo.retry) * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(future);
  const date = [
    parts.find((part) => part.type === "year")?.value,
    parts.find((part) => part.type === "month")?.value,
    parts.find((part) => part.type === "day")?.value,
  ].join("-");
  const reservationDate = new Date(`${date}T00:00:00.000Z`);
  const startsAt = new Date(`${date}T19:00:00+04:00`);
  const endsAt = new Date(`${date}T20:00:00+04:00`);
  const expiredAt = new Date(Date.now() - 60_000);
  const holdExpiry = new Date(Date.now() + 5 * 60_000);
  let offeredEntryId: string | null = null;
  let nextEntryId: string | null = null;
  let offeredReservationId: string | null = null;
  let promotedReservationId: string | null = null;

  try {
    const [customer, nextCustomer, table] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { phone: "+994501112233" }, select: { id: true } }),
      db.user.findUniqueOrThrow({ where: { phone: "+994501112244" }, select: { id: true } }),
      db.restaurantTable.findFirst({
        where: { venueId, isActive: true, capacity: { gte: 2 }, minCapacity: { lte: 2 } },
        orderBy: [{ capacity: "asc" }, { id: "asc" }],
        select: { id: true },
      }),
    ]);
    expect(table).not.toBeNull();

    const stale = await db.waitlistEntry.findMany({
      where: { venueId, reservationDate, userId: { in: [customer.id, nextCustomer.id] } },
      select: { id: true },
    });
    if (stale.length) {
      await db.tableReservation.deleteMany({
        where: { idempotencyKey: { in: stale.map((entry) => `waitlist:${entry.id}`) } },
      });
      await db.waitlistEntry.deleteMany({ where: { id: { in: stale.map((entry) => entry.id) } } });
    }

    const offered = await db.waitlistEntry.create({
      data: {
        userId: customer.id, venueId, offeredTableId: table!.id, reservationDate,
        requestedStart: startsAt, requestedEnd: endsAt, partySize: 2,
        status: "OFFERED", offerExpiresAt: expiredAt,
      },
    });
    offeredEntryId = offered.id;
    const waiting = await db.waitlistEntry.create({
      data: {
        userId: nextCustomer.id, venueId, reservationDate,
        requestedStart: startsAt, requestedEnd: endsAt, partySize: 2,
        status: "WAITING", createdAt: new Date(Date.now() - 1_000),
      },
    });
    nextEntryId = waiting.id;

    const held = await db.tableReservation.create({
      data: {
        bookingCode: `IST-RC-${offered.id.slice(0, 8).toUpperCase()}`,
        userId: customer.id, venueId, tableId: table!.id, reservationDate,
        startsAt, endsAt, partySize: 2, status: "HELD", expiresAt: holdExpiry,
        idempotencyKey: `waitlist:${offered.id}`,
      },
    });
    offeredReservationId = held.id;

    await page.goto("/");
    const secret = process.env.CRON_SECRET;
    expect(secret).toBeTruthy();
    const [acceptance, maintenance] = await Promise.all([
      page.evaluate(async (waitlistId) => {
        const response = await fetch(`/api/v1/waitlist/${waitlistId}/accept`, { method: "POST" });
        return { status: response.status, body: await response.json() };
      }, offered.id),
      page.evaluate(async (cronSecret) => {
        const response = await fetch("/api/v1/internal/maintenance", {
          method: "POST", headers: { Authorization: `Bearer ${cronSecret}` },
        });
        return { status: response.status, body: await response.json() };
      }, secret!),
    ]);

    expect(maintenance.status).toBe(200);
    expect([200, 409]).toContain(acceptance.status);

    const [finalOffered, finalWaiting, finalOldReservation, promoted] = await Promise.all([
      db.waitlistEntry.findUniqueOrThrow({ where: { id: offered.id } }),
      db.waitlistEntry.findUniqueOrThrow({ where: { id: waiting.id } }),
      db.tableReservation.findUniqueOrThrow({ where: { id: held.id } }),
      db.tableReservation.findUnique({ where: { idempotencyKey: `waitlist:${waiting.id}` } }),
    ]);
    promotedReservationId = promoted?.id ?? null;

    if (acceptance.status === 200) {
      expect(acceptance.body.accepted).toBe(true);
      expect(finalOffered.status).toBe("ACCEPTED");
      expect(finalOldReservation.status).toBe("CONFIRMED");
      expect(finalWaiting.status).toBe("WAITING");
      expect(promoted).toBeNull();
    } else {
      expect(acceptance.body.code).toBe("OFFER_EXPIRED");
      expect(finalOffered.status).toBe("EXPIRED");
      expect(finalOldReservation.status).toBe("EXPIRED");
      expect(finalWaiting.status).toBe("OFFERED");
      expect(promoted?.status).toBe("HELD");
      expect(promoted?.tableId).toBe(table!.id);
    }
  } finally {
    if (promotedReservationId) await db.tableReservation.deleteMany({ where: { id: promotedReservationId } });
    if (offeredReservationId) await db.tableReservation.deleteMany({ where: { id: offeredReservationId } });
    if (offeredEntryId) await db.waitlistEntry.deleteMany({ where: { id: offeredEntryId } });
    if (nextEntryId) {
      await db.notification.deleteMany({
        where: { user: { phone: "+994501112244" }, title: "Boş masa təklifi" },
      });
      await db.waitlistEntry.deleteMany({ where: { id: nextEntryId } });
    }
    await waitlistContext.close();
    await db.$disconnect();
  }
});

test("customer SMS opt-in creates transactional outbox jobs and opt-out suppresses future jobs", async ({ page }) => {
  const db = createE2ePrismaClient();
  const phone = "+994501234567";
  const createdNotificationIds: string[] = [];
  const consentAuditStartedAt = new Date();
  let createdConsentAuditIds: string[] = [];
  let previousPreference: { smsEnabled: boolean; smsConsentAt: Date | null; smsConsentSource: string | null } | null = null;
  let userId: string | null = null;

  try {
    await page.goto("/");
    const user = await db.user.findUniqueOrThrow({
      where: { phone },
      select: { id: true, isVerified: true },
    });
    userId = user.id;
    expect(user.isVerified).toBe(true);
    previousPreference = await db.notificationPreference.findUnique({
      where: { userId: user.id },
      select: { smsEnabled: true, smsConsentAt: true, smsConsentSource: true },
    });

    const resetOptOut = await page.evaluate(async () => {
      const response = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smsEnabled: false }),
      });
      return { status: response.status };
    });
    expect(resetOptOut.status).toBe(200);

    const enable = await page.evaluate(async () => {
      const response = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smsEnabled: true }),
      });
      return { status: response.status, body: await response.json() };
    });
    expect(enable.status).toBe(200);
    expect(enable.body.smsEnabled).toBe(true);
    expect(enable.body.smsConsentAt).toBeTruthy();
    const firstConsentTimestamp = enable.body.smsConsentAt;
    const repeatedEnable = await page.evaluate(async () => {
      const response = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smsEnabled: true }),
      });
      return { status: response.status, body: await response.json() };
    });
    expect(repeatedEnable.status).toBe(200);
    expect(repeatedEnable.body.smsConsentAt).toBe(firstConsentTimestamp);
    const grantAuditCount = await db.notificationConsentAudit.count({
      where: { userId: user.id, action: "GRANTED", createdAt: { gte: consentAuditStartedAt } },
    });
    expect(grantAuditCount).toBe(1);
    const grantAudit = await db.notificationConsentAudit.findFirst({
      where: { userId: user.id, action: "GRANTED", createdAt: { gte: consentAuditStartedAt } },
      orderBy: { createdAt: "desc" },
    });
    expect(grantAudit).toBeTruthy();

    const optedInNotification = await db.notification.create({
      data: {
        userId: user.id,
        type: "WAITLIST_OFFER",
        title: "Outbox opt-in test",
        body: "A transactional SMS outbox test.",
      },
    });
    createdNotificationIds.push(optedInNotification.id);
    const delivery = await db.notificationDelivery.findUnique({
      where: { notificationId_channel: { notificationId: optedInNotification.id, channel: "SMS" } },
    });
    expect(delivery?.status).toBe("PENDING");
    expect(delivery?.recipient).toBe(phone);

    const disable = await page.evaluate(async () => {
      const response = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smsEnabled: false }),
      });
      return { status: response.status, body: await response.json() };
    });
    expect(disable.status).toBe(200);
    expect(disable.body.smsEnabled).toBe(false);
    expect(disable.body.smsConsentAt).toBeNull();
    const revokeAudit = await db.notificationConsentAudit.findFirst({
      where: { userId: user.id, action: "REVOKED", createdAt: { gte: consentAuditStartedAt } },
      orderBy: { createdAt: "desc" },
    });
    expect(revokeAudit).toBeTruthy();
    const cancelledQueuedDelivery = await db.notificationDelivery.findUnique({
      where: { notificationId_channel: { notificationId: optedInNotification.id, channel: "SMS" } },
    });
    expect(cancelledQueuedDelivery?.status).toBe("CANCELLED");

    const optedOutNotification = await db.notification.create({
      data: {
        userId: user.id,
        type: "BOOKING_UPDATE",
        title: "Outbox opt-out test",
        body: "This must remain in-app only.",
      },
    });
    createdNotificationIds.push(optedOutNotification.id);
    const suppressedDelivery = await db.notificationDelivery.findUnique({
      where: { notificationId_channel: { notificationId: optedOutNotification.id, channel: "SMS" } },
    });
    expect(suppressedDelivery).toBeNull();

    await page.goto("/profile");
    await page.getByRole("button", { name: /Account Settings|Hesab tənzimləmələri/i }).click();
    const smsSwitch = page.getByRole("switch");
    await expect(smsSwitch).toBeVisible();
    await expect(smsSwitch).toHaveAttribute("aria-checked", "false");
    await smsSwitch.click();
    await expect(smsSwitch).toHaveAttribute("aria-checked", "true");
    const persistedPreference = await db.notificationPreference.findUniqueOrThrow({ where: { userId: user.id } });
    expect(persistedPreference.smsEnabled).toBe(true);
    await smsSwitch.click();
    await expect(smsSwitch).toHaveAttribute("aria-checked", "false");
    const consentAudits = await db.notificationConsentAudit.findMany({
      where: { userId: user.id, createdAt: { gte: consentAuditStartedAt } },
      select: { id: true, action: true },
    });
    createdConsentAuditIds = consentAudits.map((event) => event.id);
    expect(consentAudits.filter((event) => event.action === "GRANTED").length).toBeGreaterThanOrEqual(2);
    expect(consentAudits.filter((event) => event.action === "REVOKED").length).toBeGreaterThanOrEqual(2);
  } finally {
    if (userId) {
      if (createdConsentAuditIds.length) {
        await db.notificationConsentAudit.deleteMany({ where: { id: { in: createdConsentAuditIds } } });
      }
      await db.notification.deleteMany({ where: { id: { in: createdNotificationIds } } });
      if (previousPreference) {
        await db.notificationPreference.upsert({
          where: { userId },
          create: { userId, ...previousPreference },
          update: previousPreference,
        });
      } else {
        await db.notificationPreference.deleteMany({ where: { userId } });
      }
    }
    await db.$disconnect();
  }
});


test("customer can reveal an accessible locally rendered QR code for a confirmed reservation", async ({ page }, testInfo) => {
  const future = new Date(Date.now() + (20 + testInfo.retry) * 24 * 60 * 60 * 1000);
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
  const startsAt = new Date(date + "T19:00:00+04:00").toISOString();
  const endsAt = new Date(date + "T20:00:00+04:00").toISOString();

  await page.goto("/");
  const created = await page.evaluate(async ({ date, startsAt, endsAt, key }) => {
    const response = await fetch("/api/v1/table-reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({
        venueId: "00000000-0000-4000-8000-000000000005",
        date,
        startsAt,
        endsAt,
        partySize: 2,
        customerNote: "QR SVG rendering E2E",
      }),
    });
    return { status: response.status, body: await response.json() };
  }, { date, startsAt, endsAt, key: "qr-svg-" + Date.now() + "-" + testInfo.retry });
  expect(created.status).toBe(201);
  expect(typeof created.body.id).toBe("string");

  await page.goto("/table-reservations");
  const card = page.locator("article").filter({ hasText: created.body.bookingCode });
  await expect(card).toBeVisible();
  const revealButton = card.getByRole("button", { name: "Check-in tokenini göstər" });
  await revealButton.focus();
  await page.keyboard.press("Enter");

  const qr = card.getByRole("img", { name: "Check-in QR kodu " + created.body.bookingCode });
  await expect(qr).toBeVisible();
  await expect(qr.locator("path")).toHaveAttribute("d", /^M/);
  await expect(card.getByText("Birdəfəlik check-in QR kodu")).toBeVisible();

  await page.evaluate(async (reservationId) => {
    await fetch("/api/v1/table-reservations/" + encodeURIComponent(reservationId) + "/cancel", { method: "POST" });
  }, created.body.id);
});


test("compare guest count can be cleared and submitted with Enter", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("istag_compare_ids", JSON.stringify([
      "00000000-0000-4000-8000-000000000001",
    ]));
  });

  const response = await page.goto("/compare");
  expect(response?.status()).toBe(200);

  const guestCount = page.getByLabel(/Qonaq sayı:|Guests:|Гости:/);
  await expect(guestCount).toHaveValue("150");

  await guestCount.fill("");
  await expect(guestCount).toHaveValue("");

  await guestCount.fill("250");
  await guestCount.press("Enter");
  await expect(guestCount).toHaveValue("250");
  await expect(page.getByText("21,250 ₼")).toBeVisible();
});


test("new visitors start with an empty compare shortlist", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("istag_compare_ids"));
  const response = await page.goto("/compare");
  expect(response?.status()).toBe(200);
  await expect(page.getByText(/compare shortlist is empty|müqayisə siyahınız boşdur|список сравнения пуст/i)).toBeVisible();
});

test("mobile navigation exposes account links and venue compare actions", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto("/venues");
  expect(response?.status()).toBe(200);

  await page.getByRole("button", { name: /open menu|menyunu aç|открыть меню/i }).click();
  const mobileNavigation = page.getByRole("navigation", { name: /primary navigation|əsas menyu|основная навигация/i });
  await expect(mobileNavigation).toBeVisible();
  await expect(mobileNavigation.getByRole("link", { name: /profile|profil|профиль/i })).toBeVisible();

  await expect(page.getByRole("button", { name: /\+ compare|\+ müqayisə|\+ сравнить/i }).first()).toBeVisible();
});
