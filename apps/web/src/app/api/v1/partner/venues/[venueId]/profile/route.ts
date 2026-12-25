import { Prisma } from "@/generated/prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

function cleanTags(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== "string")) return null;
  const values = value.map((item) => (item as string).trim().toLocaleLowerCase()).filter(Boolean);
  if (values.some((item) => item.length > 40)) return null;
  return [...new Set(values)];
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Restoran profilini yalnız partnyor idarə edə bilər.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Profil məlumatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404);
  const venue = await prisma.venue.findFirst({
    where: { id: venueId, OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] },
    select: { id: true, name: true, description: true, district: true, address: true, phone: true, website: true, coverUrl: true, coverImagePendingUrl: true, coverImageStatus: true, coverImageRejectionReason: true, cuisineTags: true, features: true, priceLevel: true, isVerified: true, verifiedAt: true },
  });
  if (!venue) return error("FORBIDDEN", "Bu restoranın profilini görmək icazəniz yoxdur.", 403);
  return NextResponse.json({ venue: { ...venue, approvedCoverUrl: venue.coverUrl, coverUrl: venue.coverImagePendingUrl ?? venue.coverUrl } });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "Restoran profilini yalnız partnyor dəyişə bilər.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Profil yeniləməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404);
  const venue = await prisma.venue.findFirst({
    where: { id: venueId, OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] },
    select: { id: true },
  });
  if (!venue) return error("FORBIDDEN", "Bu restoranın profilini dəyişmək icazəniz yoxdur.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Profil məlumatları tələb olunur.", 422);
  const input = body as Record<string, unknown>;
  const data: Prisma.VenueUpdateInput = {};

  if ("name" in input) {
    if (typeof input.name !== "string" || input.name.trim().length < 2 || input.name.trim().length > 180) return error("INVALID_NAME", "Restoran adı 2-180 simvol olmalıdır.", 422);
    data.name = input.name.trim();
  }
  if ("description" in input) {
    if (typeof input.description !== "string" || input.description.trim().length < 20 || input.description.trim().length > 2000) return error("INVALID_DESCRIPTION", "Təsvir 20-2000 simvol olmalıdır.", 422);
    data.description = input.description.trim();
  }
  if ("district" in input) {
    if (typeof input.district !== "string" || input.district.trim().length < 2 || input.district.trim().length > 120) return error("INVALID_DISTRICT", "Rayon adı düzgün deyil.", 422);
    data.district = input.district.trim();
  }
  if ("address" in input) {
    if (typeof input.address !== "string" || input.address.trim().length < 3 || input.address.trim().length > 300) return error("INVALID_ADDRESS", "Ünvan 3-300 simvol olmalıdır.", 422);
    data.address = input.address.trim();
  }
  if ("phone" in input) {
    if (input.phone !== null && (typeof input.phone !== "string" || !/^\+994\d{9}$/.test(input.phone))) return error("INVALID_PHONE", "Telefon +994XXXXXXXXX formatında olmalıdır.", 422);
    data.phone = input.phone;
  }
  if ("website" in input) {
    if (input.website !== null && (typeof input.website !== "string" || input.website.length > 500 || !/^https:\/\//i.test(input.website))) return error("INVALID_WEBSITE", "Vebsayt HTTPS link olmalıdır.", 422);
    data.website = input.website;
  }
  let requestedCoverUrl: string | null | undefined;
  if ("coverUrl" in input) {
    if (input.coverUrl !== null && (typeof input.coverUrl !== "string" || input.coverUrl.length > 500 || !/^https:\/\//i.test(input.coverUrl))) return error("INVALID_COVER_URL", "Şəkil linki HTTPS olmalıdır.", 422);
    requestedCoverUrl = input.coverUrl as string | null;
  }
  if ("priceLevel" in input) {
    if (input.priceLevel !== null && (!Number.isInteger(input.priceLevel) || Number(input.priceLevel) < 1 || Number(input.priceLevel) > 4)) return error("INVALID_PRICE_LEVEL", "Qiymət səviyyəsi 1-4 aralığında olmalıdır.", 422);
    data.priceLevel = input.priceLevel as number | null;
  }
  if ("cuisineTags" in input) {
    const tags = cleanTags(input.cuisineTags, 10);
    if (!tags) return error("INVALID_CUISINE_TAGS", "Maksimum 10 mətbəx etiketi göndərin.", 422);
    data.cuisineTags = tags;
  }
  if ("features" in input) {
    const tags = cleanTags(input.features, 20);
    if (!tags) return error("INVALID_FEATURES", "Maksimum 20 imkan etiketi göndərin.", 422);
    data.features = tags;
  }
  if (!Object.keys(data).length && requestedCoverUrl === undefined) return error("EMPTY_UPDATE", "Yenilənəcək sahə göndərilməyib.", 422);

  const updated = await prisma.$transaction(async (tx) => {
    let mediaAudit: { action: "SUBMITTED" | "REMOVED"; imageUrl: string; previousStatus: "PENDING" | "APPROVED" | "REJECTED"; newStatus: "PENDING" | "APPROVED" } | null = null;
    if (requestedCoverUrl !== undefined) {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "venues" WHERE "id" = ${venueId}::uuid FOR UPDATE`;
      if (!locked.length) return null;
      const latest = await tx.venue.findUnique({ where: { id: venueId }, select: { coverUrl: true, coverImagePendingUrl: true, coverImageStatus: true } });
      if (!latest) return null;
      const currentDraft = latest.coverImagePendingUrl ?? latest.coverUrl;
      if (requestedCoverUrl !== currentDraft) {
        if (requestedCoverUrl) {
          data.coverImagePendingUrl = requestedCoverUrl;
          data.coverImageStatus = "PENDING";
          data.coverImageRejectionReason = null;
          data.coverImageReviewedAt = null;
          data.coverImageReviewer = { disconnect: true };
          mediaAudit = { action: "SUBMITTED", imageUrl: requestedCoverUrl, previousStatus: latest.coverImageStatus, newStatus: "PENDING" };
        } else {
          const removedUrl = latest.coverImagePendingUrl ?? latest.coverUrl;
          if (removedUrl) {
            data.coverImagePendingUrl = null;
            if (!latest.coverImagePendingUrl) data.coverUrl = null;
            data.coverImageStatus = "APPROVED";
            data.coverImageRejectionReason = null;
            data.coverImageReviewedAt = null;
            data.coverImageReviewer = { disconnect: true };
            mediaAudit = { action: "REMOVED", imageUrl: removedUrl, previousStatus: latest.coverImageStatus, newStatus: "APPROVED" };
          }
        }
      }
    }
    const saved = await tx.venue.update({ where: { id: venueId }, data, select: {
      id: true, name: true, description: true, district: true, address: true, phone: true, website: true,
      coverUrl: true, coverImagePendingUrl: true, coverImageStatus: true, coverImageRejectionReason: true, cuisineTags: true, features: true, priceLevel: true, isVerified: true,
    } });
    if (mediaAudit) await tx.venueMediaAudit.create({ data: {
      venueId, actorUserId: dbUser.id, action: mediaAudit.action, imageUrl: mediaAudit.imageUrl,
      previousStatus: mediaAudit.previousStatus, newStatus: mediaAudit.newStatus,
      reason: mediaAudit.action === "REMOVED" ? "Removed by venue partner" : null,
    } });
    return saved;
  });
  if (!updated) return error("NOT_FOUND", "Restoran tapılmadı.", 404);
  return NextResponse.json({ venue: { ...updated, approvedCoverUrl: updated.coverUrl, coverUrl: updated.coverImagePendingUrl ?? updated.coverUrl } });
}
