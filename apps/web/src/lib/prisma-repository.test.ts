import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { computeStoreQuote } from "./mockStore";
import { getMockVenueMenu, VENUE_META, venues } from "./mockData";
import {
  computePrismaQuote,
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
    expect((await listPrismaAdminPayments()).some((payment) => payment.id)).toBe(true);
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
