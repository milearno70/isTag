import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "./prisma";
import { verifyPrismaAdminVenue } from "./prismaRepository";

const databaseAvailable = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!databaseAvailable)("venue verification audit persistence", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("records actor-attributed decisions atomically and prevents audit mutation", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const [admin, venue] = await Promise.all([
      prisma.user.create({ data: { phone: `+99450${digits}1`, name: "Verification Admin", role: "SUPER_ADMIN" } }),
      prisma.venue.create({
        data: {
          name: `Verification Audit Fixture ${suffix}`,
          slug: `verification-audit-${suffix}`,
          category: "RESTAURANT",
          district: "Nəsimi",
          address: "Audit test address",
          description: "Fixture venue used to verify append-only decision auditing.",
          status: "PENDING",
        },
      }),
    ]);

    const rejected = await verifyPrismaAdminVenue(venue.id, "REJECT", "Required business documents were not supplied.", admin.id);
    expect(rejected.status).toBe(200);
    if (rejected.status !== 200) return;
    expect(rejected.venue.status).toBe("REJECTED");

    const firstEvent = await prisma.venueVerificationAudit.findFirst({ where: { venueId: venue.id } });
    expect(firstEvent).toMatchObject({
      actorUserId: admin.id,
      previousStatus: "PENDING",
      newStatus: "REJECTED",
      reason: "Required business documents were not supplied.",
    });
    if (!firstEvent) throw new Error("Expected a venue verification audit event.");

    await expect(prisma.venueVerificationAudit.update({
      where: { id: firstEvent.id },
      data: { reason: "tampered" },
    })).rejects.toThrow(/append-only/i);
    await expect(prisma.venueVerificationAudit.delete({
      where: { id: firstEvent.id },
    })).rejects.toThrow(/append-only/i);

    const approved = await verifyPrismaAdminVenue(venue.id, "APPROVE", "Documents were reviewed and accepted.", admin.id);
    expect(approved.status).toBe(200);
    if (approved.status !== 200) return;
    expect(approved.venue.status).toBe("APPROVED");

    const history = await prisma.venueVerificationAudit.findMany({
      where: { venueId: venue.id },
      orderBy: { createdAt: "asc" },
    });
    expect(history).toHaveLength(2);
    expect(history.map((event) => [event.previousStatus, event.newStatus])).toEqual([
      ["PENDING", "REJECTED"],
      ["REJECTED", "APPROVED"],
    ]);
  });
});
