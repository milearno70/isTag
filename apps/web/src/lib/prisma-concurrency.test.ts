import crypto from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { NextRequest } from "next/server";
import { POST as runMaintenance } from "../app/api/v1/internal/maintenance/route";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "./prisma";
import { buildPeakReservationQuery, selectPeakReservationHour } from "./partnerAnalyticsMetrics";

const databaseAvailable = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!databaseAvailable)("PostgreSQL reservation concurrency", () => {
  let venueId = "";
  let hallId = "";
  let tableId = "";
  let firstUserId = "";
  let secondUserId = "";
  const eventDate = new Date(Date.now() + 370 * 24 * 60 * 60 * 1000);
  const tableDate = new Date(Date.now() + 380 * 24 * 60 * 60 * 1000);

  beforeAll(async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const venue = await prisma.venue.create({
      data: {
        name: `Concurrency Test Venue ${suffix}`,
        slug: `concurrency-test-${suffix}`,
        category: "WEDDING_HALL",
        district: "Bakı",
        address: "Test address",
        description: "Temporary concurrency test fixture",
        status: "APPROVED",
      },
    });
    venueId = venue.id;
    const hall = await prisma.hall.create({
      data: {
        venueId,
        name: "Concurrency Hall",
        minCapacity: 1,
        maxCapacity: 500,
        baseRentFee: 100,
        photos: [],
      },
    });
    hallId = hall.id;
    const table = await prisma.restaurantTable.create({
      data: { venueId, name: "Concurrency Table", minCapacity: 1, capacity: 4, isActive: true },
    });
    tableId = table.id;
    const users = await Promise.all([
      prisma.user.create({ data: { phone: `+99450${digits}1`, name: "Test One", isVerified: true } }),
      prisma.user.create({ data: { phone: `+99450${digits}2`, name: "Test Two", isVerified: true } }),
    ]);
    firstUserId = users[0].id;
    secondUserId = users[1].id;
  });

  afterAll(async () => {
    if (tableId) await prisma.tableReservation.deleteMany({ where: { tableId } });
    if (tableId) await prisma.restaurantTable.delete({ where: { id: tableId } });
    if (hallId) await prisma.availabilityCalendar.deleteMany({ where: { hallId } });
    if (hallId) await prisma.booking.deleteMany({ where: { hallId } });
    if (hallId) await prisma.hall.delete({ where: { id: hallId } });
    if (venueId) await prisma.venue.delete({ where: { id: venueId } });
    if (firstUserId) await prisma.user.delete({ where: { id: firstUserId } });
    if (secondUserId) await prisma.user.delete({ where: { id: secondUserId } });
    await prisma.$disconnect();
  });

  it("allows only one concurrent restaurant table reservation for an overlapping time range", async () => {
    const startsAt = new Date(tableDate.getTime() + 18 * 60 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
    const create = (userId: string) => prisma.tableReservation.create({
      data: {
        bookingCode: "IST-TABLE-" + crypto.randomUUID().slice(0, 12),
        userId,
        venueId,
        tableId,
        reservationDate: tableDate,
        startsAt,
        endsAt,
        partySize: 2,
        status: "CONFIRMED",
        idempotencyKey: "table-concurrency-" + crypto.randomUUID(),
      },
    });
    const results = await Promise.allSettled([create(firstUserId), create(secondUserId)]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toMatch(/P2004|23P01|exclusion|overlap/i);
  });


  it("stores a staff walk-in without a customer account and records the actor audit", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const venue = await prisma.venue.create({
      data: {
        name: `Walk-in Test Venue ${suffix}`,
        slug: `walkin-test-${suffix}`,
        category: "RESTAURANT",
        district: "Bakı",
        address: "Test address",
        description: "Temporary walk-in fixture",
        status: "APPROVED",
      },
    });
    const staff = await prisma.user.create({
      data: { phone: `+99451${digits}1`, name: "Walk-in Staff", role: "VENUE_STAFF", venueId: venue.id },
    });
    const table = await prisma.restaurantTable.create({
      data: { venueId: venue.id, name: "Walk-in Table", minCapacity: 1, capacity: 4, isActive: true },
    });
    const startsAt = new Date(Date.now() + 3600000);
    const endsAt = new Date(startsAt.getTime() + 120 * 60000);
    let reservationId = "";
    try {
      const reservation = await prisma.tableReservation.create({
        data: {
          bookingCode: "IST-WI-" + suffix.toUpperCase(),
          userId: null,
          customerName: "Walk-in Guest",
          customerPhone: "+994501234567",
          createdByUserId: staff.id,
          source: "WALK_IN",
          venueId: venue.id,
          tableId: table.id,
          reservationDate: new Date(startsAt.toISOString().slice(0, 10) + "T00:00:00.000Z"),
          startsAt,
          endsAt,
          partySize: 2,
          status: "SEATED",
          idempotencyKey: "walk-in-test-" + suffix,
        },
      });
      reservationId = reservation.id;
      const audit = await prisma.tableReservationAudit.create({
        data: {
          reservationId: reservation.id,
          actorUserId: staff.id,
          action: "WALK_IN_REGISTERED",
          fromStatus: null,
          toStatus: "SEATED",
          metadata: { source: "WALK_IN", partySize: 2, tableId: table.id },
        },
      });
      expect(reservation.userId).toBeNull();
      expect(reservation.customerName).toBe("Walk-in Guest");
      expect(reservation.createdByUserId).toBe(staff.id);
      expect(reservation.source).toBe("WALK_IN");
      expect(audit.actorUserId).toBe(staff.id);
      expect(audit.action).toBe("WALK_IN_REGISTERED");
      expect(audit.toStatus).toBe("SEATED");
    } finally {
      if (reservationId) {
        await prisma.tableReservationAudit.deleteMany({ where: { reservationId } });
        await prisma.tableReservation.delete({ where: { id: reservationId } });
      }
      await prisma.restaurantTable.delete({ where: { id: table.id } });
      await prisma.user.delete({ where: { id: staff.id } });
      await prisma.venue.delete({ where: { id: venue.id } });
    }
  });

  it("allows one concurrent FULL_DAY booking and rejects the other", async () => {
    const call = (userId: string, key: string) =>
      prisma.$queryRaw<{ booking_id: string }[]>(Prisma.sql`
        SELECT * FROM istag_create_booking(
          ${userId}::uuid,
          ${hallId}::uuid,
          ${eventDate.toISOString().slice(0, 10)}::date,
          ${"FULL_DAY"}::"BookingSlot",
          ${80}::int,
          ARRAY[]::uuid[],
          ${key},
          ${30}::numeric
        )
      `);

    const results = await Promise.allSettled([call(firstUserId, "concurrency-a"), call(secondUserId, "concurrency-b")]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<{ booking_id: string }[]> => result.status === "fulfilled",
    );
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0].reason)).toMatch(/23P01|already|bron|slot/i);
  });


  it("applies each venue's no-show grace and never overwrites a seated reservation", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const venues = await Promise.all([
      prisma.venue.create({ data: { name: `No-show short grace ${suffix}`, slug: `no-show-short-${suffix}`, category: "RESTAURANT", district: "Bakı", address: "Test address", description: "No-show grace integration fixture", status: "APPROVED", timeZone: "Asia/Baku" } }),
      prisma.venue.create({ data: { name: `No-show long grace ${suffix}`, slug: `no-show-long-${suffix}`, category: "RESTAURANT", district: "Bakı", address: "Test address", description: "No-show grace integration fixture", status: "APPROVED", timeZone: "Asia/Baku" } }),
    ]);
    const [shortVenue, longVenue] = venues;
    const venueIds = venues.map((venue) => venue.id);
    await Promise.all([
      prisma.tableReservationPolicy.create({ data: { venueId: shortVenue.id, noShowGraceMinutes: 5 } }),
      prisma.tableReservationPolicy.create({ data: { venueId: longVenue.id, noShowGraceMinutes: 30 } }),
    ]);
    const tables = await Promise.all([
      prisma.restaurantTable.create({ data: { venueId: shortVenue.id, name: `Short grace ${suffix}`, minCapacity: 1, capacity: 4, isActive: true } }),
      prisma.restaurantTable.create({ data: { venueId: shortVenue.id, name: `Already seated ${suffix}`, minCapacity: 1, capacity: 4, isActive: true } }),
      prisma.restaurantTable.create({ data: { venueId: longVenue.id, name: `Long grace ${suffix}`, minCapacity: 1, capacity: 4, isActive: true } }),
    ]);
    const tableIds = tables.map((table) => table.id);
    const now = new Date();
    const startsAt = new Date(now.getTime() - 10 * 60_000);
    const endsAt = new Date(now.getTime() + 50 * 60_000);
    const dateParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const reservationDateText = [dateParts.find((part) => part.type === "year")?.value, dateParts.find((part) => part.type === "month")?.value, dateParts.find((part) => part.type === "day")?.value].join("-");
    const reservationDate = new Date(`${reservationDateText}T00:00:00.000Z`);
    const createReservation = (index: number, venueId: string, tableId: string, status: "CONFIRMED" | "SEATED") => prisma.tableReservation.create({
      data: {
        bookingCode: `IST-NS-${suffix}-${index}`,
        userId: null,
        customerName: "No-show Grace Test",
        source: "WALK_IN",
        venueId,
        tableId,
        reservationDate,
        startsAt,
        endsAt,
        partySize: 2,
        status,
        idempotencyKey: `no-show-grace-${suffix}-${index}`,
      },
      select: { id: true },
    });
    const reservations = await Promise.all([
      createReservation(1, shortVenue.id, tables[0].id, "CONFIRMED"),
      createReservation(2, longVenue.id, tables[2].id, "CONFIRMED"),
      createReservation(3, shortVenue.id, tables[1].id, "SEATED"),
    ]);
    const reservationIds = reservations.map((reservation) => reservation.id);
    const previousSecret = process.env.CRON_SECRET;
    const previousPersistence = process.env.PRISMA_PERSISTENCE;
    const testSecret = `no-show-grace-test-${crypto.randomUUID()}-secret`;
    vi.stubEnv("CRON_SECRET", testSecret);
    vi.stubEnv("PRISMA_PERSISTENCE", "true");
    try {
      expect(process.env.DATABASE_URL).toBeTruthy();
      expect(process.env.PRISMA_PERSISTENCE).toBe("true");
      const response = await runMaintenance(new NextRequest("http://localhost/api/v1/internal/maintenance", {
        method: "POST",
        headers: { authorization: `Bearer ${testSecret}` },
      }));
      expect(response.status).toBe(200);
      const body = await response.json() as { noShowReservations: number };
      expect(body.noShowReservations).toBeGreaterThanOrEqual(1);
      const updated = await prisma.tableReservation.findMany({
        where: { id: { in: reservationIds } },
        select: { id: true, status: true },
      });
      const statusById = new Map(updated.map((reservation) => [reservation.id, reservation.status]));
      expect(statusById.get(reservations[0].id)).toBe("NO_SHOW");
      expect(statusById.get(reservations[1].id)).toBe("CONFIRMED");
      expect(statusById.get(reservations[2].id)).toBe("SEATED");
    } finally {
      vi.unstubAllEnvs();
      if (previousSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previousSecret;
      if (previousPersistence === undefined) delete process.env.PRISMA_PERSISTENCE;
      else process.env.PRISMA_PERSISTENCE = previousPersistence;
      await prisma.tableReservation.deleteMany({ where: { id: { in: reservationIds } } });
      await prisma.restaurantTable.deleteMany({ where: { id: { in: tableIds } } });
      await prisma.tableReservationPolicy.deleteMany({ where: { venueId: { in: venueIds } } });
      await prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
    }
  }, 30_000);


  it("groups peak reservation starts by each venue's local time and respects inclusive date filters", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const venues = await Promise.all([
      prisma.venue.create({ data: { name: `Peak Baku ${suffix}`, slug: `peak-baku-${suffix}`, category: "RESTAURANT", district: "Bakı", address: "Test", description: "Peak-hour fixture", status: "APPROVED", timeZone: "Asia/Baku" } }),
      prisma.venue.create({ data: { name: `Peak UTC ${suffix}`, slug: `peak-utc-${suffix}`, category: "RESTAURANT", district: "Test", address: "Test", description: "Peak-hour fixture", status: "APPROVED", timeZone: "UTC" } }),
    ]);
    const venueIds = venues.map((venue) => venue.id);
    const tableSpecs = [
      { venueId: venues[0].id, name: "Baku 1" },
      { venueId: venues[0].id, name: "Baku 2" },
      { venueId: venues[0].id, name: "Baku next day" },
      { venueId: venues[1].id, name: "UTC 1" },
      { venueId: venues[1].id, name: "UTC 2" },
    ];
    const tables = await Promise.all(tableSpecs.map((spec) => prisma.restaurantTable.create({
      data: { venueId: spec.venueId, name: `${spec.name} ${suffix}`, minCapacity: 1, capacity: 4, isActive: true },
    })));
    const day = "2027-06-15";
    const nextDay = "2027-06-16";
    const starts = [
      new Date("2027-06-15T18:30:00.000Z"),
      new Date("2027-06-15T18:45:00.000Z"),
      new Date("2027-06-16T18:30:00.000Z"),
      new Date("2027-06-15T18:30:00.000Z"),
      new Date("2027-06-15T18:45:00.000Z"),
    ];
    const reservations = await Promise.all(tables.map((table, index) => {
      const startsAt = starts[index];
      const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
      const dateText = index === 2 ? nextDay : day;
      return prisma.tableReservation.create({
        data: {
          bookingCode: `IST-PH-${suffix}-${index}`, userId: null, customerName: "Peak hour guest", source: "WALK_IN",
          venueId: table.venueId, tableId: table.id, reservationDate: new Date(`${dateText}T00:00:00.000Z`),
          startsAt, endsAt, blockedUntil: endsAt, partySize: 2, status: "CONFIRMED",
          idempotencyKey: `peak-hour-${suffix}-${index}`,
        },
        select: { id: true },
      });
    }));
    try {
      const rows = await prisma.$queryRaw<Array<{ venueId: string; hour: number; count: number }>>(buildPeakReservationQuery(venueIds, new Date(`${day}T00:00:00.000Z`), new Date(`${day}T00:00:00.000Z`)));
      const byVenue = new Map<string, Array<{ hour: number; count: number }>>();
      for (const row of rows) {
        const venueRows = byVenue.get(row.venueId) ?? [];
        venueRows.push({ hour: row.hour, count: row.count });
        byVenue.set(row.venueId, venueRows);
      }
      expect(selectPeakReservationHour(byVenue.get(venues[0].id) ?? [])).toEqual({ hour: 22, count: 2 });
      expect(selectPeakReservationHour(byVenue.get(venues[1].id) ?? [])).toEqual({ hour: 18, count: 2 });
    } finally {
      await prisma.tableReservation.deleteMany({ where: { id: { in: reservations.map((reservation) => reservation.id) } } });
      await prisma.restaurantTable.deleteMany({ where: { id: { in: tables.map((table) => table.id) } } });
      await prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
    }
  }, 30_000);
});
