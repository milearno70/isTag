import { expect, test } from "@playwright/test";

test.use({ storageState: "e2e/.auth/partner.json" });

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


test("partner can manage tables and opening hours only for its owned venue", async ({ page }) => {
  const venueId = "00000000-0000-4000-8000-000000000005";
  await page.goto("/partner");
  const created = await page.evaluate(async ({ venueId, name }) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/tables`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, capacity: 4, minCapacity: 1, area: "E2E" }),
    });
    return { status: response.status, body: await response.json() };
  }, { venueId, name: `E2E Table ${Date.now()}` });
  expect(created.status).toBe(201);
  const tableId = created.body.table.id as string;

  const patched = await page.evaluate(async ({ venueId, tableId }) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/tables/${tableId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ capacity: 6, name: "E2E Updated Table" }),
    });
    return { status: response.status, body: await response.json() };
  }, { venueId, tableId });
  expect(patched.status).toBe(200);
  expect(patched.body.table.capacity).toBe(6);

  const hours = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/opening-hours`);
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(hours.status).toBe(200);
  expect(Array.isArray(hours.body.items)).toBe(true);

  const updatedHours = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/opening-hours`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours: [{ weekday: 0, isClosed: false, opensAt: "08:00", closesAt: "23:30" }] }),
    });
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(updatedHours.status).toBe(200);

  const removed = await page.evaluate(async ({ venueId, tableId }) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/tables/${tableId}`, { method: "DELETE" });
    return { status: response.status, body: await response.json() };
  }, { venueId, tableId });
  expect(removed.status).toBe(200);
  expect(removed.body.deactivated).toBe(true);
});

test("partner check-in is single-use and another tenant cannot access the reservation", async ({ page, browser }, testInfo) => {
  const venueId = "00000000-0000-4000-8000-000000000005";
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
  const startsAt = new Date(`${date}T18:00:00+04:00`).toISOString();
  const endsAt = new Date(`${date}T19:00:00+04:00`).toISOString();
  const customerContext = await browser.newContext({ baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000", storageState: "e2e/.auth/customer.json" });
  const outsiderContext = await browser.newContext({ baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000", storageState: "e2e/.auth/outsider-partner.json" });
  try {
    const customerPage = await customerContext.newPage();
    await customerPage.goto("/");
    const booking = await customerPage.evaluate(async ({ venueId, date, startsAt, endsAt, key }) => {
      const response = await fetch("/api/v1/table-reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ venueId, date, startsAt, endsAt, partySize: 2, customerNote: "Partner check-in E2E" }),
      });
      return { status: response.status, body: await response.json() };
    }, { venueId, date, startsAt, endsAt, key: `partner-checkin-${testInfo.retry}-${Date.now()}` });
    expect(booking.status).toBe(201);

    const outsiderPage = await outsiderContext.newPage();
    await outsiderPage.goto("/");
    const denied = await outsiderPage.evaluate(async ({ venueId, reservationId, qrToken }) => {
      const [tables, cancel, checkIn] = await Promise.all([
        fetch(`/api/v1/partner/venues/${venueId}/tables`),
        fetch(`/api/v1/partner/table-reservations/${reservationId}/cancel`, { method: "POST" }),
        fetch("/api/v1/qr/check-in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: qrToken }),
        }),
      ]);
      const notes = await fetch(`/api/v1/partner/table-reservations/${reservationId}/notes`);
      return [tables.status, cancel.status, checkIn.status, notes.status];
    }, { venueId, reservationId: booking.body.id, qrToken: booking.body.qrToken });
    expect(denied).toEqual([403, 403, 403, 403]);

    await page.addInitScript((qrToken) => {
      class TestBarcodeDetector {
        async detect() { return [{ rawValue: qrToken }]; }
      }
      Object.defineProperty(window, "BarcodeDetector", { configurable: true, value: TestBarcodeDetector });
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: { getUserMedia: async () => new MediaStream() },
      });
      HTMLMediaElement.prototype.play = async function () { return; };
    }, booking.body.qrToken);

    await page.goto("/partner/table-reservations");
    const scanner = page.getByRole("region", { name: "QR kamera skaneri" });
    await expect(scanner).toBeVisible();
    await scanner.getByRole("button", { name: "Kamera ilə QR skan et" }).click();
    const scannedTokenInput = page.getByRole("textbox", { name: "Müştərinin birdəfəlik QR tokeni" });
    await expect(scannedTokenInput).toHaveValue(booking.body.qrToken);
    await expect(scanner.getByRole("status")).toContainText("QR token oxundu");
    await scannedTokenInput.focus();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.insertText(booking.body.qrToken);
    await expect(scannedTokenInput).toHaveValue(booking.body.qrToken);
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    await expect(scannedTokenInput).toHaveValue("");
    await expect(page.getByText("Xüsusi iş saatları, bayramlar və bağlanmalar")).toBeVisible();
    // Wait for the partner's venue list and client hydration before editing controlled inputs.
    await expect(page.getByTestId("special-hours-save")).toBeEnabled();
    // Use a fixed future venue-local date so this test never closes today's service day.
    const specialDate = new Date("2027-06-15T12:00:00+04:00");
    const specialDateValue = "2027-06-15";
    await page.getByTestId("special-hours-date").fill(specialDateValue);
    await expect(page.getByTestId("special-hours-date")).toHaveValue(specialDateValue);
    await page.getByTestId("special-hours-closed").check();
    await page.getByTestId("special-hours-note").fill("E2E bayram bağlanması");
    await page.getByTestId("special-hours-save").click();
    const closureRow = page.getByTestId(`special-hours-row-${specialDateValue}`);
    await expect(closureRow.getByText("Bağlıdır")).toBeVisible();
    await closureRow.getByTestId("special-hours-delete").click();
    await expect(closureRow).toHaveCount(0);

    const overnightDateValue = "2027-06-16";
    await page.getByTestId("special-hours-date").fill(overnightDateValue);
    await expect(page.getByTestId("special-hours-date")).toHaveValue(overnightDateValue);
    await page.getByTestId("special-hours-closed").uncheck();
    await page.getByLabel("Açılış vaxtı").fill("18:00");
    await page.getByLabel("Bağlanış vaxtı").fill("02:00");
    await page.getByTestId("special-hours-note").fill("E2E gecəyarısından sonrakı saatlar");
    await page.getByTestId("special-hours-save").click();
    const overnightRow = page.getByTestId(`special-hours-row-${overnightDateValue}`);
    await expect(overnightRow.getByText("18:00–02:00")).toBeVisible();
    await overnightRow.getByTestId("special-hours-delete").click();
    await expect(overnightRow).toHaveCount(0);

    const internalNote = await page.evaluate(async (reservationId) => {
      const response = await fetch(`/api/v1/partner/table-reservations/${reservationId}/notes`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: "Internal staff note: guest requested a quiet table." }),
      });
      return { status: response.status, body: await response.json() };
    }, booking.body.id);
    expect(internalNote.status).toBe(201);
    expect(internalNote.body.body).toBe("Internal staff note: guest requested a quiet table.");

    const customerReservationData = await customerPage.evaluate(async () => {
      const response = await fetch("/api/v1/table-reservations");
      return response.json();
    });
    const customerReservation = customerReservationData.items.find((item: { id: string }) => item.id === booking.body.id);
    expect(customerReservation).toBeDefined();
    expect(customerReservation).not.toHaveProperty("internalNotes");
    expect(JSON.stringify(customerReservation)).not.toContain("Internal staff note");

    const modifiedDateValue = new Date(future.getTime() + 24 * 60 * 60 * 1000);
    const modifiedParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(modifiedDateValue);
    const modifiedDate = [modifiedParts.find((part) => part.type === "year")?.value, modifiedParts.find((part) => part.type === "month")?.value, modifiedParts.find((part) => part.type === "day")?.value].join("-");
    const partnerModified = await page.evaluate(async ({ reservationId, date, startTime, endTime }) => {
      const response = await fetch(`/api/v1/partner/table-reservations/${reservationId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, startTime, endTime, partySize: 3 }),
      });
      return { status: response.status, body: await response.json() };
    }, { reservationId: booking.body.id, date: modifiedDate, startTime: "18:00", endTime: "19:00" });
    expect(partnerModified.status).toBe(200);
    expect(partnerModified.body.partySize).toBe(3);

    const concurrentScans = await page.evaluate(async (qrToken) => Promise.all([1, 2].map(async () => {
      const response = await fetch("/api/v1/qr/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: qrToken }),
      });
      return { status: response.status, body: await response.json() };
    })), booking.body.qrToken);
    expect(concurrentScans.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(concurrentScans.find((result) => result.status === 200)?.body.checkedIn).toBe(true);
    expect(concurrentScans.find((result) => result.status === 409)?.body.code).toBe("ALREADY_CHECKED_IN");

    const replay = await page.evaluate(async (qrToken) => {
      const response = await fetch("/api/v1/qr/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: qrToken }),
      });
      return { status: response.status, body: await response.json() };
    }, booking.body.qrToken);
    expect(replay.status).toBe(409);
    expect(replay.body.code).toBe("ALREADY_CHECKED_IN");

    const reviewBeforeCompletion = await customerPage.evaluate(async (venueId) => {
      const response = await fetch(`/api/v1/venues/${venueId}/reviews`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, comment: "Verified visit before completion." }),
      });
      return { status: response.status, body: await response.json() };
    }, venueId);
    expect(reviewBeforeCompletion.status).toBe(409);
    expect(reviewBeforeCompletion.body.code).toBe("COMPLETED_BOOKING_REQUIRED");

    const completedAfterQr = await page.evaluate(async (reservationId) => {
      const response = await fetch(`/api/v1/partner/table-reservations/${reservationId}/status`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "COMPLETE" }),
      });
      return { status: response.status, body: await response.json() };
    }, booking.body.id);
    expect(completedAfterQr.status).toBe(200);
    expect(completedAfterQr.body.status).toBe("COMPLETED");
    const verifiedReview = await customerPage.evaluate(async (venueId) => {
      const response = await fetch(`/api/v1/venues/${venueId}/reviews`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, comment: "Verified visit after partner completion." }),
      });
      return { status: response.status, body: await response.json() };
    }, venueId);
    expect(verifiedReview.status).toBe(201);
    expect(verifiedReview.body.verified).toBe(true);

    const manualDateValue = new Date(future.getTime() + 3 * 24 * 60 * 60 * 1000);
    const manualParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(manualDateValue);
    const manualDate = [manualParts.find((part) => part.type === "year")?.value, manualParts.find((part) => part.type === "month")?.value, manualParts.find((part) => part.type === "day")?.value].join("-");
    const manualBooking = await customerPage.evaluate(async ({ venueId, date }) => {
      const response = await fetch("/api/v1/table-reservations", {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": `manual-seat-${Date.now()}` },
        body: JSON.stringify({ venueId, date, startsAt: new Date(`${date}T18:00:00+04:00`).toISOString(), endsAt: new Date(`${date}T19:00:00+04:00`).toISOString(), partySize: 2 }),
      });
      return { status: response.status, body: await response.json() };
    }, { venueId, date: manualDate });
    expect(manualBooking.status).toBe(201);
    const manualSeat = await page.evaluate(async (reservationId) => {
      const response = await fetch(`/api/v1/partner/table-reservations/${reservationId}/status`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "SEAT" }),
      });
      return { status: response.status, body: await response.json() };
    }, manualBooking.body.id);
    expect(manualSeat.status).toBe(200);
    expect(manualSeat.body.status).toBe("SEATED");
    const manualComplete = await page.evaluate(async (reservationId) => {
      const response = await fetch(`/api/v1/partner/table-reservations/${reservationId}/status`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "COMPLETE" }),
      });
      return { status: response.status, body: await response.json() };
    }, manualBooking.body.id);
    expect(manualComplete.status).toBe(200);
    expect(manualComplete.body.status).toBe("COMPLETED");
  } finally {
    await customerContext.close();
    await outsiderContext.close();
  }
});


test("partner can configure a separate restaurant table reservation policy", async ({ page }) => {
  const venueId = "00000000-0000-4000-8000-000000000005";
  await page.goto("/partner/policies");
  await expect(page.getByRole("heading", { name: "Masa rezervasiyası qaydaları" })).toBeVisible();

  const current = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/table-reservation-policy`);
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(current.status).toBe(200);
  expect(current.body.policy.defaultDurationMinutes).toBe(120);
  expect(current.body.policy.minimumDurationMinutes).toBe(60);
  expect(current.body.policy.maximumDurationMinutes).toBe(240);

  const invalid = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/table-reservation-policy`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        defaultDurationMinutes: 45,
        minimumDurationMinutes: 30,
        maximumDurationMinutes: 240,
        noShowGraceMinutes: 15,
        customerCancellationCutoffMinutes: 60,
      }),
    });
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(invalid.status).toBe(422);
  expect(invalid.body.code).toBe("VALIDATION_ERROR");

  const saved = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/table-reservation-policy`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        defaultDurationMinutes: 120,
        minimumDurationMinutes: 60,
        maximumDurationMinutes: 240,
        noShowGraceMinutes: 20,
        customerCancellationCutoffMinutes: 90,
        turnoverBufferMinutes: 15,
      }),
    });
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(saved.status).toBe(200);
  expect(saved.body.policy.noShowGraceMinutes).toBe(20);
  expect(saved.body.policy.customerCancellationCutoffMinutes).toBe(90);
  expect(saved.body.policy.turnoverBufferMinutes).toBe(15);
});


test("partner can register a walk-in and see the guest in the reservation list", async ({ page }) => {
  const venueId = "00000000-0000-4000-8000-000000000005";
  await page.goto("/partner/table-reservations");
  await expect(page.getByText("Walk-in qeydiyyatı", { exact: true })).toBeVisible();

  // Walk-ins are only valid while the venue is open. Use a special-hours entry for
  // today's venue-local date: it cannot be overwritten by parallel tests that edit
  // weekly hours, and the window always contains "now" plus the 60-minute visit.
  const openingHours = await page.evaluate(async (venueId) => {
    const current = await fetch(`/api/v1/partner/venues/${venueId}/opening-hours`);
    const { timeZone } = await current.json();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date());
    const get = (type: string) => parts.find((part) => part.type === type)?.value;
    const morning = Number(get("hour")) < 12;
    const response = await fetch(`/api/v1/partner/venues/${venueId}/special-hours`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: `${get("year")}-${get("month")}-${get("day")}`,
        isClosed: false,
        // Morning: 00:00-23:59. Afternoon/evening: 12:00 until 11:59 next day.
        opensAt: morning ? "00:00" : "12:00",
        closesAt: morning ? "23:59" : "11:59",
      }),
    });
    return response.status;
  }, venueId);
  expect(openingHours).toBe(200);

  // Give this test a dedicated, guaranteed-free table. The disposable E2E database
  // may contain other concurrent bookings on the seeded tables.
  const dedicatedTable = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/tables`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: `E2E Walk-in ${Date.now()}`, capacity: 4, minCapacity: 1, area: "E2E" }),
    });
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(dedicatedTable.status).toBe(201);

  const key = `walk-in-e2e-${Date.now()}`;
  const result = await page.evaluate(async ({ venueId, key, tableId }) => {
    const response = await fetch(`/api/v1/partner/venues/${venueId}/walk-ins`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ customerName: "E2E Walk-in Guest", partySize: 2, durationMinutes: 60, tableId }),
    });
    return { status: response.status, body: await response.json() };
  }, { venueId, key, tableId: dedicatedTable.body.table.id });

  expect(result.status, JSON.stringify(result.body)).toBe(201);
  expect(result.body.reservation.source).toBe("WALK_IN");
  expect(result.body.reservation.userId).toBeNull();
  expect(result.body.reservation.status).toBe("SEATED");
  expect(result.body.reservation.createdByUserId).toBeTruthy();

  const list = await page.evaluate(async () => {
    const response = await fetch("/api/v1/partner/table-reservations");
    return { status: response.status, body: await response.json() };
  });
  expect(list.status).toBe(200);
  expect(list.body.items.some((item: { id: string; customerName: string | null }) =>
    item.id === result.body.reservation.id && item.customerName === "E2E Walk-in Guest")).toBe(true);

  const walkInStart = new Date(result.body.reservation.startsAt).getTime();
  const walkInDate = String(result.body.reservation.reservationDate).slice(0, 10);
  const filteredHistory = await page.evaluate(async ({ venueId, date, startsAfter, startsBefore }) => {
    const params = new URLSearchParams({
      venueId, from: date, to: date, partySize: "2", status: "SEATED", pageSize: "1", startsAfter, startsBefore,
    });
    const response = await fetch(`/api/v1/partner/table-reservations?${params}`);
    return { status: response.status, body: await response.json() };
  }, {
    venueId,
    date: walkInDate,
    startsAfter: new Date(walkInStart - 60_000).toISOString(),
    startsBefore: new Date(walkInStart + 60_000).toISOString(),
  });
  expect(filteredHistory.status).toBe(200);
  expect(filteredHistory.body.items.some((item: { id: string }) => item.id === result.body.reservation.id)).toBe(true);
  expect(filteredHistory.body.items.length).toBeLessThanOrEqual(1);

  const invalidPartySize = await page.evaluate(async () => (await fetch("/api/v1/partner/table-reservations?partySize=99")).status);
  expect(invalidPartySize).toBe(400);
  const invalidCursor = await page.evaluate(async () => (await fetch("/api/v1/partner/table-reservations?cursor=invalid")).status);
  expect(invalidCursor).toBe(400);
  const unownedVenue = await page.evaluate(async () => (await fetch("/api/v1/partner/table-reservations?venueId=00000000-0000-4000-8000-000000000099")).status);
  expect(unownedVenue).toBe(403);
});
