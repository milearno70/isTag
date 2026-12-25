import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { createE2ePrismaClient } from "./db";

const prisma = createE2ePrismaClient();
const authDirectory = path.resolve(process.cwd(), "e2e/.auth");

const accounts = [
  { name: "customer", phone: "+994501234567", role: "CUSTOMER", displayName: "E2E Customer" },
  { name: "partner", phone: "+994502223344", role: "VENUE_ADMIN", displayName: "E2E Partner" },
  { name: "admin", phone: "+994509990000", role: "SUPER_ADMIN", displayName: "E2E Admin" },
  { name: "waitlist-customer", phone: "+994501112233", role: "CUSTOMER", displayName: "E2E Waitlist Customer" },
  { name: "logout-customer", phone: "+994501112244", role: "CUSTOMER", displayName: "E2E Logout Customer" },
  { name: "outsider-partner", phone: "+994503335566", role: "VENUE_ADMIN", displayName: "E2E Outsider Partner" },
] as const;

const e2eRestaurantId = "00000000-0000-4000-8000-000000000005";
const e2eTableId = "00000000-0000-4000-8300-000000000005";

export default async function globalSetup() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Playwright E2E session seeding is forbidden in production.");
  }
  if (process.env.PRISMA_PERSISTENCE !== "true" || !process.env.DATABASE_URL) {
    throw new Error("E2E requires PRISMA_PERSISTENCE=true and a dedicated DATABASE_URL.");
  }

  await mkdir(authDirectory, { recursive: true });
  try {
    const users = new Map<string, { id: string }>();
    for (const account of accounts) {
      const user = await prisma.user.upsert({
        where: { phone: account.phone },
        update: account.name === "waitlist-customer" || account.name === "logout-customer" || account.name === "outsider-partner"
          ? { role: account.role, isVerified: true }
          : {},
        create: {
          phone: account.phone,
          name: account.displayName,
          role: account.role,
          isVerified: true,
        },
        select: { id: true },
      });
      users.set(account.name, user);
      const token = crypto.randomUUID();
      const tokenHash = crypto.createHash("sha256").update(token, "utf8").digest("hex");
      await prisma.session.create({
        data: {
          tokenHash,
          userId: user.id,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });

      await writeFile(
        path.join(authDirectory, `${account.name}.json`),
        JSON.stringify({
          cookies: [{
            name: "session",
            value: token,
            domain: "127.0.0.1",
            path: "/",
            expires: Math.floor(Date.now() / 1000) + 3600,
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          }],
          origins: [],
        }, null, 2),
        { mode: 0o600 },
      );
    }

    const partner = users.get("partner");
    if (!partner) throw new Error("Missing E2E partner user.");

    // Use a seeded restaurant as the deterministic fixture for real booking API tests.
    await prisma.venue.update({
      where: { id: e2eRestaurantId },
      data: { ownerId: partner.id, status: "APPROVED" },
    });
    await prisma.restaurantTable.upsert({
      where: { id: e2eTableId },
      update: {
        venueId: e2eRestaurantId,
        name: "Playwright Test Table",
        capacity: 8,
        minCapacity: 1,
        isActive: true,
        area: "E2E",
      },
      create: {
        id: e2eTableId,
        venueId: e2eRestaurantId,
        name: "Playwright Test Table",
        capacity: 8,
        minCapacity: 1,
        isActive: true,
        area: "E2E",
      },
    });

    for (let weekday = 0; weekday < 7; weekday += 1) {
      await prisma.openingHour.upsert({
        where: { venueId_weekday: { venueId: e2eRestaurantId, weekday } },
        update: { opensAt: "08:00", closesAt: "23:30", isClosed: false },
        create: {
          venueId: e2eRestaurantId,
          weekday,
          opensAt: "08:00",
          closesAt: "23:30",
          isClosed: false,
        },
      });
    }

    const e2ePendingVenueId = "00000000-0000-4000-8000-000000000006";
    await prisma.venue.upsert({
      where: { id: e2ePendingVenueId },
      update: {
        ownerId: partner.id,
        name: "Playwright Pending Venue",
        slug: "playwright-pending-venue",
        category: "RESTAURANT",
        status: "PENDING",
        district: "Xətai",
        address: "Playwright E2E fixture",
        description: "Disposable venue used by the admin verification browser test.",
        isVerified: false,
        verifiedAt: null,
      },
      create: {
        id: e2ePendingVenueId,
        ownerId: partner.id,
        name: "Playwright Pending Venue",
        slug: "playwright-pending-venue",
        category: "RESTAURANT",
        status: "PENDING",
        district: "Xətai",
        address: "Playwright E2E fixture",
        description: "Disposable venue used by the admin verification browser test.",
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}
