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

  const pagination = await page.evaluate(async () => {
    const endpoints = ["/api/v1/admin/payments", "/api/v1/admin/refunds"];
    const responses = await Promise.all(endpoints.map(async (endpoint) => {
      const [first, second, invalidPage, invalidSize] = await Promise.all([
        fetch(`${endpoint}?page=1&pageSize=5`),
        fetch(`${endpoint}?page=2&pageSize=5`),
        fetch(`${endpoint}?page=0`),
        fetch(`${endpoint}?pageSize=51`),
      ]);
      const [firstBody, secondBody, invalidPageBody, invalidSizeBody] = await Promise.all([
        first.json(), second.json(), invalidPage.json(), invalidSize.json(),
      ]);
      return {
        statuses: [first.status, second.status, invalidPage.status, invalidSize.status],
        first: firstBody,
        second: secondBody,
        invalidPage: invalidPageBody,
        invalidSize: invalidSizeBody,
      };
    }));
    return responses;
  });
  for (const result of pagination) {
    expect(result.statuses).toEqual([200, 200, 400, 400]);
    expect(result.first.page).toBe(1);
    expect(result.second.page).toBe(2);
    expect(result.first.pageSize).toBe(5);
    expect(result.second.pageSize).toBe(5);
    expect(result.first.items.length).toBeLessThanOrEqual(5);
    expect(result.second.items.length).toBeLessThanOrEqual(5);
    expect(result.first).toHaveProperty("pages");
    expect(result.invalidPage.code).toBe("INVALID_PAGINATION");
    expect(result.invalidSize.code).toBe("INVALID_PAGINATION");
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
  const approvedVenue = listed.body.items.find((venue: { id: string }) => venue.id === venueId);
  expect(approvedVenue).toBeTruthy();
  expect(approvedVenue.profileCompleteness).toEqual(expect.objectContaining({
    percent: expect.any(Number),
    completeFields: expect.any(Number),
    totalFields: 7,
    missingFields: expect.any(Array),
  }));
  expect(approvedVenue.profileCompleteness.percent).toBeGreaterThanOrEqual(0);
  expect(approvedVenue.profileCompleteness.percent).toBeLessThanOrEqual(100);

  const history = await page.evaluate(async (venueId) => {
    const response = await fetch(`/api/v1/admin/venues/${venueId}/verification`);
    return { status: response.status, body: await response.json() };
  }, venueId);
  expect(history.status).toBe(200);
  expect(history.body.items.length).toBeGreaterThan(0);
  expect(history.body.items[0]).toEqual(expect.objectContaining({
    previousStatus: "PENDING",
    newStatus: "APPROVED",
    actor: expect.objectContaining({ id: expect.any(String), name: expect.any(String) }),
  }));
  const anonymousAuditStatus = await page.evaluate(async (venueId) => (
    await fetch(`/api/v1/admin/venues/${venueId}/verification`, { credentials: "omit" })
  ).status, venueId);
  expect(anonymousAuditStatus).toBe(401);

  const publicCatalog = await page.evaluate(async () => {
    const response = await fetch("/api/v1/venues");
    return { status: response.status, body: await response.json() };
  });
  expect(publicCatalog.status).toBe(200);
  expect(JSON.stringify(publicCatalog.body)).not.toContain("verificationAudits");
  expect(JSON.stringify(publicCatalog.body)).not.toContain("rejectionReason");
});


test("admin refund request is idempotent and non-Stripe settlement stays manual", async ({ page }) => {
  await page.goto("/admin");
  const payments = await page.evaluate(async () => {
    const response = await fetch("/api/v1/admin/payments");
    return { status: response.status, body: await response.json() };
  });
  expect(payments.status).toBe(200);
  const payment = payments.body.items.find((item: { status: string; refundableAmount: number }) =>
    item.status === "PAID" && item.refundableAmount >= 100,
  );
  expect(payment).toBeTruthy();

  const idempotencyKey = "playwright-admin-refund-e2e";
  const create = async (amount: number) => page.evaluate(async ({ paymentId, amount, idempotencyKey }) => {
    const response = await fetch(`/api/v1/admin/payments/${paymentId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ amount }),
    });
    return { status: response.status, body: await response.json() };
  }, { paymentId: payment.id, amount, idempotencyKey });

  const requested = await create(100);
  expect([200, 201]).toContain(requested.status);
  expect(requested.body.status).toBe("PENDING");

  const replay = await create(100);
  expect(replay.status).toBe(200);
  expect(replay.body.id).toBe(requested.body.id);

  const conflict = await create(101);
  expect(conflict.status).toBe(409);
  expect(conflict.body.code).toBe("IDEMPOTENCY_CONFLICT");

  const process = await page.evaluate(async (refundId) => {
    const response = await fetch(`/api/v1/admin/refunds/${refundId}/process`, { method: "POST" });
    return { status: response.status, body: await response.json() };
  }, requested.body.id);
  expect(process.status).toBe(409);
  expect(process.body.code).toBe("MANUAL_PROVIDER_REFUND");
});

test("partner cover replacements preserve the approved image until admin moderation", async ({ page, browser }) => {
  const venueId = "00000000-0000-4000-8000-000000000005";
  await page.goto("/admin");
  const partnerContext = await browser.newContext({ storageState: "e2e/.auth/partner.json" });
  const partnerPage = await partnerContext.newPage();
  await partnerPage.goto("/");
  try {
    const initialProfile = await partnerPage.evaluate(async (venueId) => {
      const response = await fetch(`/api/v1/partner/venues/${venueId}/profile`);
      return { status: response.status, body: await response.json() };
    }, venueId);
    expect(initialProfile.status).toBe(200);
    const previouslyApprovedCover = initialProfile.body.venue.approvedCoverUrl ?? null;
    const firstCover = "https://images.example.test/e2e-approved-cover.jpg";
    const changed = await partnerPage.evaluate(async ({ venueId, coverUrl }) => {
      const response = await fetch(`/api/v1/partner/venues/${venueId}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverUrl }),
      });
      return { status: response.status, body: await response.json() };
    }, { venueId, coverUrl: firstCover });
    expect(changed.status).toBe(200);
    expect(changed.body.venue.coverImageStatus).toBe("PENDING");

    const hidden = await page.evaluate(async (venueId) => {
      const response = await fetch("/api/v1/venues?pageSize=50");
      const body = await response.json();
      return body.items.find((item: { id: string }) => item.id === venueId);
    }, venueId);
    expect(hidden.coverUrl).toBe(previouslyApprovedCover ?? "");

    const discoverHidden = await page.evaluate(async (venueId) => {
      const response = await fetch("/api/v1/discover?category=RESTAURANT&pageSize=50");
      const body = await response.json();
      return body.items.find((item: { id: string }) => item.id === venueId);
    }, venueId);
    expect(discoverHidden.coverUrl).toBe(previouslyApprovedCover);
    expect(discoverHidden).not.toHaveProperty("coverImageStatus");
    expect(discoverHidden).not.toHaveProperty("isVerified");

    const approved = await page.evaluate(async ({ venueId }) => {
      const response = await fetch(`/api/v1/admin/venues/${venueId}/cover-image-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "APPROVE", reason: "Reviewed in E2E." }),
      });
      return { status: response.status, body: await response.json() };
    }, { venueId });
    expect(approved.status).toBe(200);
    expect(approved.body.venue.coverImageStatus).toBe("APPROVED");

    const visible = await page.evaluate(async (venueId) => {
      const response = await fetch("/api/v1/venues?pageSize=50");
      const body = await response.json();
      return body.items.find((item: { id: string }) => item.id === venueId);
    }, venueId);
    expect(visible.coverUrl).toBe(firstCover);

    const secondCover = "https://images.example.test/e2e-rejected-cover.jpg";
    const secondChange = await partnerPage.evaluate(async ({ venueId, coverUrl }) => {
      const response = await fetch(`/api/v1/partner/venues/${venueId}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverUrl }),
      });
      return { status: response.status, body: await response.json() };
    }, { venueId, coverUrl: secondCover });
    expect(secondChange.status).toBe(200);
    expect(secondChange.body.venue.coverImageStatus).toBe("PENDING");

    const rejected = await page.evaluate(async ({ venueId }) => {
      const response = await fetch(`/api/v1/admin/venues/${venueId}/cover-image-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "REJECT", reason: "Image is unrelated to the venue." }),
      });
      return { status: response.status, body: await response.json() };
    }, { venueId });
    expect(rejected.status).toBe(200);
    expect(rejected.body.venue.coverImageStatus).toBe("REJECTED");

    const rejectedHidden = await page.evaluate(async (venueId) => {
      const response = await fetch("/api/v1/venues?pageSize=50");
      const body = await response.json();
      return body.items.find((item: { id: string }) => item.id === venueId);
    }, venueId);
    expect(rejectedHidden.coverUrl).toBe(firstCover);

    const discoverAfterReject = await page.evaluate(async (venueId) => {
      const response = await fetch("/api/v1/discover?category=RESTAURANT&pageSize=50");
      const body = await response.json();
      return body.items.find((item: { id: string }) => item.id === venueId);
    }, venueId);
    expect(discoverAfterReject.coverUrl).toBe(firstCover);

    const history = await page.evaluate(async (venueId) => {
      const response = await fetch(`/api/v1/admin/venues/${venueId}/cover-image-review`);
      return { status: response.status, body: await response.json() };
    }, venueId);
    expect(history.status).toBe(200);
    expect(history.body.items).toHaveLength(4);
    expect(history.body.items[0]).toMatchObject({
      previousStatus: "PENDING",
      newStatus: "REJECTED",
      reason: "Image is unrelated to the venue.",
    });
    expect(history.body.items[1]).toMatchObject({ action: "SUBMITTED", newStatus: "PENDING" });
    expect(history.body.items[2]).toMatchObject({ action: "APPROVED", newStatus: "APPROVED" });
    expect(history.body.items[3]).toMatchObject({ action: "SUBMITTED", newStatus: "PENDING" });
    const anonymousAuditStatus = await page.evaluate(async (venueId) => (
      await fetch(`/api/v1/admin/venues/${venueId}/cover-image-review`, { credentials: "omit" })
    ).status, venueId);
    expect(anonymousAuditStatus).toBe(401);

    const outsiderContext = await browser.newContext({ storageState: "e2e/.auth/outsider-partner.json" });
    const outsiderPage = await outsiderContext.newPage();
    await outsiderPage.goto("/");
    try {
      const denied = await outsiderPage.evaluate(async (venueId) => (
        await fetch(`/api/v1/partner/venues/${venueId}/profile`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ coverUrl: "https://images.example.test/unauthorized.jpg" }),
        })
      ).status, venueId);
      expect(denied).toBe(403);
    } finally {
      await outsiderContext.close();
    }
  } finally {
    await partnerContext.close();
  }
});
