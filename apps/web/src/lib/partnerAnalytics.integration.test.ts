import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import { GET as getPartnerAnalytics } from "../app/api/v1/partner/analytics/route";
import { getRequestAppUser } from "./firebaseServerAuth";
import { prisma } from "./prisma";

vi.mock("./firebaseServerAuth", () => ({
  getRequestAppUser: vi.fn(),
}));

const enabled = process.env.ISTAG_DB_INTEGRATION === "true";

describe.skipIf(!enabled)("partner operational analytics PostgreSQL integration", () => {
  afterAll(async () => {
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });

  it("calculates terminal outcome rates, identified repeat customers and current waitlist statuses within the selected date range", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const phoneSuffix = String(crypto.randomInt(1_000_000, 9_999_999));
    const owner = await prisma.user.create({
      data: { phone: "+99450" + phoneSuffix, name: "Analytics Partner", role: "VENUE_ADMIN" },
    });
    const customers = await Promise.all([
      prisma.user.create({ data: { phone: "+99451" + phoneSuffix, name: "Repeat Customer" } }),
      prisma.user.create({ data: { phone: "+99452" + phoneSuffix, name: "Single Customer" } }),
    ]);
    const venue = await prisma.venue.create({
      data: {
        ownerId: owner.id,
        name: "Analytics Fixture " + suffix,
        slug: "analytics-fixture-" + suffix,
        category: "RESTAURANT",
        district: "Bakı",
        address: "Analytics test address",
        description: "Temporary partner analytics integration fixture",
        status: "APPROVED",
        timeZone: "Asia/Baku",
      },
    });
    const tableIds: string[] = [];
    const reservationIds: string[] = [];
    const waitlistIds: string[] = [];
    const previousPersistence = process.env.PRISMA_PERSISTENCE;

    try {
      const reservationDate = new Date("2026-12-15T00:00:00.000Z");
      const reservationCases = [
        { key: "completed-a1", userId: customers[0].id, status: "COMPLETED" as const, utcHour: 15 },
        { key: "completed-a2", userId: customers[0].id, status: "COMPLETED" as const, utcHour: 15 },
        { key: "completed-b1", userId: customers[1].id, status: "COMPLETED" as const, utcHour: 17 },
        { key: "cancelled-a", userId: customers[0].id, status: "CANCELLED" as const, utcHour: 18 },
        { key: "no-show-b", userId: customers[1].id, status: "NO_SHOW" as const, utcHour: 19 },
        { key: "confirmed-a", userId: customers[0].id, status: "CONFIRMED" as const, utcHour: 20 },
      ];

      for (const item of reservationCases) {
        const table = await prisma.restaurantTable.create({
          data: {
            venueId: venue.id,
            name: "Analytics table " + item.key + " " + suffix,
            minCapacity: 1,
            capacity: 4,
            isActive: true,
          },
        });
        tableIds.push(table.id);
        const startsAt = new Date(Date.UTC(2026, 11, 15, item.utcHour, 0, 0));
        const reservation = await prisma.tableReservation.create({
          data: {
            bookingCode: "IST-AN-" + suffix + "-" + item.key,
            userId: item.userId,
            venueId: venue.id,
            tableId: table.id,
            reservationDate,
            startsAt,
            endsAt: new Date(startsAt.getTime() + 60 * 60_000),
            partySize: 2,
            status: item.status,
            idempotencyKey: "analytics-" + suffix + "-" + item.key,
          },
          select: { id: true },
        });
        reservationIds.push(reservation.id);
      }

      const waitlistStatuses = ["WAITING", "OFFERED", "ACCEPTED", "EXPIRED", "CANCELLED"] as const;
      for (let index = 0; index < waitlistStatuses.length; index += 1) {
        const startsAt = new Date(Date.UTC(2026, 11, 15, 19, 0, 0));
        const entry = await prisma.waitlistEntry.create({
          data: {
            userId: customers[index % customers.length].id,
            venueId: venue.id,
            reservationDate,
            requestedStart: startsAt,
            requestedEnd: new Date(startsAt.getTime() + 60 * 60_000),
            partySize: 2,
            status: waitlistStatuses[index],
          },
          select: { id: true },
        });
        waitlistIds.push(entry.id);
      }

      vi.stubEnv("PRISMA_PERSISTENCE", "true");
      vi.mocked(getRequestAppUser).mockResolvedValue({
        id: owner.id,
        phone: owner.phone,
        name: owner.name,
        role: "PARTNER",
      } as never);

      const response = await getPartnerAnalytics(new NextRequest(
        "http://localhost/api/v1/partner/analytics?from=2026-12-01&to=2026-12-31",
      ));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.venues).toHaveLength(1);
      expect(body.venues[0]).toMatchObject({
        venueId: venue.id,
        tableReservations: 6,
        terminalTableReservations: 5,
        cancellationRate: 1 / 6,
        noShowRate: 1 / 6,
        peakReservationHour: 19,
        peakReservationCount: 2,
        identifiedCompletedCustomers: 2,
        repeatCustomers: 1,
        repeatCustomerRate: 0.5,
        tableReservationStatuses: {
          confirmed: 1,
          completed: 3,
          cancelled: 1,
          noShow: 1,
        },
        waitlistStatuses: {
          waiting: 1,
          offered: 1,
          accepted: 1,
          expired: 1,
          cancelled: 1,
        },
      });
      expect(body.totals).toMatchObject({
        terminalTableReservations: 5,
        cancelledTableReservations: 1,
        noShowTableReservations: 1,
        cancellationRate: 1 / 6,
        noShowRate: 1 / 6,
        waitlistAccepted: 1,
        waitlistOffered: 1,
        waitlistWaiting: 1,
      });
    } finally {
      vi.mocked(getRequestAppUser).mockReset();
      if (previousPersistence === undefined) delete process.env.PRISMA_PERSISTENCE;
      else process.env.PRISMA_PERSISTENCE = previousPersistence;
      if (waitlistIds.length) await prisma.waitlistEntry.deleteMany({ where: { id: { in: waitlistIds } } });
      if (reservationIds.length) await prisma.tableReservation.deleteMany({ where: { id: { in: reservationIds } } });
      if (tableIds.length) await prisma.restaurantTable.deleteMany({ where: { id: { in: tableIds } } });
      await prisma.venue.delete({ where: { id: venue.id } });
      await prisma.user.deleteMany({ where: { id: { in: [owner.id, ...customers.map((customer) => customer.id)] } } });
    }
  });
});
