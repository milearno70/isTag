import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "./prisma";
import { listPrismaVenueMediaAudits, reviewPrismaVenueCoverImage } from "./prismaRepository";

const databaseAvailable = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!databaseAvailable)("venue cover-image moderation", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("audits reviewer decisions and makes media history append-only", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const [admin, venue] = await Promise.all([
      prisma.user.create({ data: { phone: `+99451${digits}1`, name: "Media Review Admin", role: "SUPER_ADMIN" } }),
      prisma.venue.create({
        data: {
          name: `Media Review Fixture ${suffix}`,
          slug: `media-review-${suffix}`,
          category: "RESTAURANT",
          district: "Nəsimi",
          address: "Media review test address",
          description: "Fixture venue used to verify cover image moderation.",
          coverUrl: "https://images.example.test/pending-cover.jpg",
          coverImageStatus: "PENDING",
          status: "APPROVED",
        },
      }),
    ]);

    const rejected = await reviewPrismaVenueCoverImage(venue.id, "REJECT", "Image contains an unreadable logo.", admin.id);
    expect(rejected.status).toBe(200);
    if (rejected.status !== 200) return;
    expect(rejected.venue.coverImageStatus).toBe("REJECTED");

    const firstEvent = await prisma.venueMediaAudit.findFirst({ where: { venueId: venue.id } });
    expect(firstEvent).toMatchObject({
      actorUserId: admin.id,
      imageUrl: "https://images.example.test/pending-cover.jpg",
      previousStatus: "PENDING",
      newStatus: "REJECTED",
      reason: "Image contains an unreadable logo.",
    });
    if (!firstEvent) throw new Error("Expected a cover-image audit event.");

    await expect(prisma.venueMediaAudit.update({
      where: { id: firstEvent.id },
      data: { reason: "tampered" },
    })).rejects.toThrow(/append-only/i);
    await expect(prisma.venueMediaAudit.delete({
      where: { id: firstEvent.id },
    })).rejects.toThrow(/append-only/i);

    await prisma.venue.update({
      where: { id: venue.id },
      data: { coverUrl: "https://images.example.test/replacement.jpg", coverImageStatus: "PENDING", coverImageRejectionReason: null },
    });
    const approved = await reviewPrismaVenueCoverImage(venue.id, "APPROVE", "Replacement image is suitable.", admin.id);
    expect(approved.status).toBe(200);
    if (approved.status !== 200) return;
    expect(approved.venue.coverImageStatus).toBe("APPROVED");

    const history = await listPrismaVenueMediaAudits(venue.id);
    expect(history).toHaveLength(2);
    expect(history?.map((event) => [event.previousStatus, event.newStatus])).toEqual([
      ["APPROVED", "APPROVED"],
      ["PENDING", "REJECTED"],
    ]);
  });
});
