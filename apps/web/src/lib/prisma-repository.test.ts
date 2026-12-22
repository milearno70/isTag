import crypto from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { computeStoreQuote } from "./mockStore";
import { getMockVenueMenu, VENUE_META, venues } from "./mockData";
import {
  computePrismaQuote,
  createPrismaReservation,
  confirmPrismaPayment,
  cancelPrismaReservation,
  createPrismaPartnerBlock,
  createPrismaAdminRefund,
  processPrismaRefund,
  deletePrismaPartnerBlock,
  getPrismaPartnerCalendar,
  createPrismaPartnerDish,
  updatePrismaPartnerDish,
  createPrismaPartnerPackage,
  updatePrismaPartnerPackage,
  getPrismaHallAvailability,
  getPrismaPartnerVenueMenu,
  getPrismaVenue,
  getPrismaVenueMenu,
  listPrismaAdminPayments,
  listPrismaCatalogVenues,
  listPrismaPartnerVenues,
} from "./prismaRepository";
import { prisma } from "./prisma";
import { deleteSession, getSession, saveSession } from "./redisState";

const enabled = process.env.ISTAG_DB_INTEGRATION === "true";
const venueId = venues[0].id;
const hallId = VENUE_META[venueId].halls[0].id;

describe.skipIf(!enabled)("PostgreSQL repository integration", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("serves the seeded public venue, menu, and availability from PostgreSQL", async () => {
    const catalog = await listPrismaCatalogVenues({ page: 1, pageSize: 50 });
    expect(catalog.items.some((item) => item.id === venueId)).toBe(true);

    const venue = await getPrismaVenue(venueId);
    expect(venue?.id).toBe(venueId);
    expect(venue?.halls.some((hall) => hall.id === hallId)).toBe(true);

    const menu = await getPrismaVenueMenu(venueId);
    expect(menu?.packages.length).toBeGreaterThan(0);
    expect(menu?.extras.length).toBeGreaterThan(0);

    const today = new Date().toISOString().slice(0, 10);
    const availability = await getPrismaHallAvailability(hallId, today, today);
    expect(availability).toHaveLength(1);
    expect(availability?.[0].date).toBe(today);
  });

  it("calculates the same seeded menu quote as the API reference implementation", async () => {
    const menu = getMockVenueMenu(venueId);
    expect(menu?.packages[0]).toBeDefined();
    const selection = {
      hallId,
      packageId: menu!.packages[0].id,
      guests: 40,
      swaps: [],
      extraDishIds: [],
    };
    const expected = computeStoreQuote(selection);
    const actual = await computePrismaQuote(selection);
    expect(actual.status).toBe(200);
    if (actual.status === 200 && expected.status === 200) {
      expect(actual.quote).toEqual(expected.quote);
    }
  });

  it("limits partner data to the venue owner and exposes database payments", async () => {
    const partner = { id: crypto.randomUUID(), phone: "+994502223344", name: "Integration Partner", role: "PARTNER" as const };
    const owned = await listPrismaPartnerVenues(partner);
    expect(owned.some((venue) => venue.id === venueId)).toBe(true);
    const menu = await getPrismaPartnerVenueMenu(partner, venueId);
    expect(menu.status).toBe(200);
    const payments = await listPrismaAdminPayments({ skip: 0, take: 50 });
    expect(payments.items.some((payment) => payment.id)).toBe(true);
    expect(payments.total).toBeGreaterThanOrEqual(payments.items.length);
  });

  it("does not grant or rewrite privileged roles from a session payload", async () => {
    const phone = "+99450" + String(crypto.randomInt(1_000_000, 9_999_999));
    const token = crypto.randomBytes(32).toString("hex");
    const previousPersistence = process.env.PRISMA_PERSISTENCE;
    process.env.PRISMA_PERSISTENCE = "true";
    const attemptedAdmin = { id: crypto.randomUUID(), phone, name: "Untrusted Admin", role: "ADMIN" as const };
    try {
      await saveSession(token, attemptedAdmin, 60);
      const loaded = await getSession(token);
      expect(loaded).toMatchObject({ phone, role: "CUSTOMER" });
      const databaseUser = await prisma.user.findUnique({ where: { phone } });
      expect(databaseUser?.role).toBe("CUSTOMER");
    } finally {
      await deleteSession(token);
      await prisma.user.deleteMany({ where: { phone } });
      if (previousPersistence === undefined) delete process.env.PRISMA_PERSISTENCE;
      else process.env.PRISMA_PERSISTENCE = previousPersistence;
    }
  });

  it("creates a PostgreSQL reservation, confirms payment idempotently, and cancels it", async () => {
    const phone = "+99450" + String(crypto.randomInt(1_000_000, 9_999_999));
    const user = { id: crypto.randomUUID(), phone, name: "Booking Integration", role: "CUSTOMER" as const };
    const menu = getMockVenueMenu(venueId);
    expect(menu?.packages[0]).toBeDefined();
    const date = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const idempotencyKey = "integration-booking-" + crypto.randomUUID();
    let bookingId: string | undefined;
    try {
      const reservation = await createPrismaReservation({
        user,
        idempotencyKey,
        date,
        slot: "EVENING",
        selection: {
          hallId,
          packageId: menu!.packages[0].id,
          guests: 40,
          swaps: [],
          extraDishIds: [],
        },
      });
      bookingId = reservation.id;
      expect(reservation.status).toBe("HELD");

      const paymentInput = {
        reservationId: reservation.id,
        provider: "stripe",
        providerTransactionId: "pi_test_" + crypto.randomUUID().replaceAll("-", ""),
        idempotencyKey: "integration-payment-" + crypto.randomUUID(),
        amountQepik: reservation.quote.deposit,
        rawPayload: { source: "postgres-integration-test" },
      };
      const firstPayment = await confirmPrismaPayment(paymentInput);
      const replay = await confirmPrismaPayment(paymentInput);
      expect(firstPayment?.payment_id).toBeTruthy();
      expect(replay?.payment_id).toBe(firstPayment?.payment_id);
      expect(replay?.already_processed).toBe(true);

      const previousStripeKey = process.env.STRIPE_SECRET_KEY;
      try {
        process.env.STRIPE_SECRET_KEY = "sk_test_integration";
        const stripeRefundId = "re_" + crypto.randomUUID().replaceAll("-", "");
        vi.stubGlobal("fetch", vi.fn()
          .mockRejectedValueOnce(new Error("simulated network timeout"))
          .mockResolvedValueOnce(new Response(JSON.stringify({ id: stripeRefundId, status: "pending" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }))
          .mockResolvedValueOnce(new Response(JSON.stringify({ id: stripeRefundId, status: "succeeded" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })));
        const refundKey = "refund-integration-" + crypto.randomUUID();
        const refundAmountQepik = Math.max(1, Math.floor(reservation.quote.deposit / 2));
        const refund = await createPrismaAdminRefund(firstPayment!.payment_id, refundAmountQepik, refundKey);
        expect(refund.status).toBe(201);
        if (refund.status !== 201) throw new Error("Refund request was not recorded");
        expect(refund.refund.status).toBe("PENDING");
        const accepted = await processPrismaRefund(refund.refund.id);
        expect(accepted.status).toBe(200);
        if (accepted.status === 200) expect(accepted.refund.status).toBe("PENDING");
        const reconciled = await processPrismaRefund(refund.refund.id);
        expect(reconciled.status).toBe(200);
        if (reconciled.status === 200) expect(reconciled.refund.status).toBe("PROCESSED");
        const persistedRefund = await prisma.refund.findUnique({ where: { id: refund.refund.id } });
        expect(persistedRefund?.status).toBe("PROCESSED");
        const paymentAfterPartialRefund = await prisma.payment.findUnique({ where: { id: firstPayment!.payment_id } });
        expect(paymentAfterPartialRefund?.status).toBe("PARTIALLY_REFUNDED");
        const paymentPage = await listPrismaAdminPayments({ skip: 0, take: 50 });
        const listedPayment = paymentPage.items.find((item) => item.id === firstPayment!.payment_id);
        expect(listedPayment?.refundableAmount).toBe(reservation.quote.deposit - refundAmountQepik);
        const replayedRefund = await createPrismaAdminRefund(firstPayment!.payment_id, refundAmountQepik, refundKey);
        expect(replayedRefund.status).toBe(200);
        if (replayedRefund.status === 200) expect(replayedRefund.refund.id).toBe(refund.refund.id);
        const conflictingRefund = await createPrismaAdminRefund(firstPayment!.payment_id, refundAmountQepik + 1, refundKey);
        expect(conflictingRefund.status).toBe(409);
      } finally {
        vi.unstubAllGlobals();
        if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
        else process.env.STRIPE_SECRET_KEY = previousStripeKey;
      }

      const cancelled = await cancelPrismaReservation(user, reservation.id);
      expect(cancelled.status).toBe("CANCELLED");
      const stored = await prisma.booking.findUnique({ where: { id: reservation.id } });
      expect(stored?.status).toBe("CANCELLED");
    } finally {
      if (bookingId) {
        await prisma.refund.deleteMany({ where: { bookingId } });
        await prisma.payment.deleteMany({ where: { bookingId } });
        await prisma.booking.deleteMany({ where: { id: bookingId } });
        await prisma.availabilityCalendar.deleteMany({ where: { hallId, date: new Date(date + "T00:00:00.000Z") } });
      }
      await prisma.session.deleteMany({ where: { user: { is: { phone } } } });
      await prisma.user.deleteMany({ where: { phone } });
    }
  });

  it("persists partner menu edits and calendar blocks in PostgreSQL", async () => {
    const partner = { id: crypto.randomUUID(), phone: "+994502223344", name: "Integration Partner", role: "PARTNER" as const };
    const date = new Date(Date.now() + 410 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const createdMenuIds: string[] = [];
    try {
      const dish = await createPrismaPartnerDish(partner, venueId, {
        name: "Integration Dish " + crypto.randomUUID().slice(0, 6),
        category: "Test",
        pricePerPerson: 250,
        available: true,
      });
      if (dish.status !== 201) throw new Error(dish.message);
      createdMenuIds.push(dish.dish.id);

      const pkg = await createPrismaPartnerPackage(partner, venueId, {
        name: "Integration Package " + crypto.randomUUID().slice(0, 6),
        type: "STANDARD",
        pricePerPerson: 1500,
        dishIds: [dish.dish.id],
      });
      if (pkg.status !== 201) throw new Error(pkg.message);
      createdMenuIds.push(pkg.pkg.id);

      const updatedDish = await updatePrismaPartnerDish(partner, dish.dish.id, {
        name: dish.dish.name,
        category: "Updated",
        pricePerPerson: 300,
        available: true,
      });
      expect(updatedDish.status).toBe(200);

      const updatedPackage = await updatePrismaPartnerPackage(partner, pkg.pkg.id, {
        name: pkg.pkg.name,
        type: "BIRTHDAY",
        pricePerPerson: 1800,
        dishIds: [dish.dish.id],
      });
      expect(updatedPackage.status).toBe(200);

      const block = await createPrismaPartnerBlock(partner, hallId, date);
      if (block.status !== 201) throw new Error(block.message);
      const calendar = await getPrismaPartnerCalendar(partner, hallId, date, date);
      expect(calendar.status).toBe(200);
      if (calendar.status === 200) expect(calendar.items[0]?.status).toBe("BLOCKED");

      const removed = await deletePrismaPartnerBlock(partner, block.block.id);
      expect(removed.status).toBe(204);
      const reopened = await getPrismaPartnerCalendar(partner, hallId, date, date);
      expect(reopened.status).toBe(200);
      if (reopened.status === 200) expect(reopened.items.every((item) => item.status === "FREE")).toBe(true);
    } finally {
      await prisma.menuItem.deleteMany({ where: { id: { in: createdMenuIds } } });
      await prisma.availabilityCalendar.deleteMany({
        where: { hallId, date: new Date(date + "T00:00:00.000Z") },
      });
    }
  });

  it("executes expiry and completed-booking maintenance functions", async () => {
    const expired = await prisma.$queryRaw<Array<{ count: number }>>`SELECT istag_expire_held_bookings() AS count`;
    const completed = await prisma.$queryRaw<Array<{ count: number }>>`SELECT istag_complete_past_bookings() AS count`;
    expect(Number(expired[0]?.count ?? 0)).toBeGreaterThanOrEqual(0);
    expect(Number(completed[0]?.count ?? 0)).toBeGreaterThanOrEqual(0);
  });

  it("stores only a hash of the login token in PostgreSQL and supports expiry deletion", async () => {
    const previous = process.env.PRISMA_PERSISTENCE;
    process.env.PRISMA_PERSISTENCE = "true";
    const phone = "+99450" + String(crypto.randomInt(1_000_000, 9_999_999));
    const token = crypto.randomBytes(32).toString("hex");
    const user = { id: crypto.randomUUID(), phone, name: "Session Integration", role: "CUSTOMER" as const };
    try {
      await saveSession(token, user, 60);
      const loaded = await getSession(token);
      expect(loaded).toMatchObject({ phone, name: "Session Integration", role: "CUSTOMER" });
      const tokenHash = crypto.createHash("sha256").update(token, "utf8").digest("hex");
      expect(await prisma.session.findUnique({ where: { tokenHash } })).not.toBeNull();
      expect(await prisma.session.findUnique({ where: { tokenHash: token } })).toBeNull();
      await deleteSession(token);
      expect(await getSession(token)).toBeNull();
    } finally {
      await prisma.session.deleteMany({ where: { user: { is: { phone } } } });
      await prisma.user.deleteMany({ where: { phone } });
      if (previous === undefined) delete process.env.PRISMA_PERSISTENCE;
      else process.env.PRISMA_PERSISTENCE = previous;
    }
  });
});
