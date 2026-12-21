import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

const allowedCategories = new Set(["RESTAURANT", "WEDDING_HALL", "LOUNGE"]);
const allowedSorts = new Set(["recommended", "rating", "popular", "price", "newest"]);

function positiveInt(value: string | null, fallback: number, max: number) {
  if (!value || !/^\d+$/.test(value)) return fallback;
  return Math.min(max, Math.max(1, Number(value)));
}

export async function GET(request: NextRequest) {
  if (!isPrismaPersistenceEnabled()) {
    return NextResponse.json({ code: "PERSISTENCE_DISABLED", message: "Ağıllı axtarış üçün PostgreSQL aktiv olmalıdır.", details: [] }, { status: 503 });
  }
  const params = request.nextUrl.searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  const district = (params.get("district") ?? "").trim().slice(0, 80);
  const category = (params.get("category") ?? "RESTAURANT").toUpperCase();
  const cuisine = (params.get("cuisine") ?? "").split(",").map((x) => x.trim().toLocaleLowerCase()).filter(Boolean).slice(0, 8);
  const features = (params.get("features") ?? "").split(",").map((x) => x.trim().toLocaleLowerCase()).filter(Boolean).slice(0, 12);
  const minRatingRaw = params.get("minRating");
  const minRating = minRatingRaw && /^\d(?:\.\d)?$/.test(minRatingRaw) ? Number(minRatingRaw) : undefined;
  const maxPriceLevelRaw = params.get("maxPriceLevel");
  const maxPriceLevel = maxPriceLevelRaw && /^[1-4]$/.test(maxPriceLevelRaw) ? Number(maxPriceLevelRaw) : undefined;
  const sort = allowedSorts.has(params.get("sort") ?? "") ? params.get("sort")! : "recommended";
  const page = positiveInt(params.get("page"), 1, 10000);
  const pageSize = positiveInt(params.get("pageSize"), 12, 50);

  if (!allowedCategories.has(category)) {
    return NextResponse.json({ code: "INVALID_CATEGORY", message: "Kateqoriya düzgün deyil.", details: [] }, { status: 400 });
  }
  if (minRating !== undefined && (minRating < 0 || minRating > 5)) {
    return NextResponse.json({ code: "INVALID_RATING", message: "minRating 0-5 aralığında olmalıdır.", details: [] }, { status: 400 });
  }

  const and: Prisma.VenueWhereInput[] = [];
  if (district) and.push({ district: { contains: district, mode: "insensitive" } });
  if (cuisine.length) and.push({ cuisineTags: { hasSome: cuisine } });
  if (features.length) and.push({ features: { hasSome: features } });
  if (minRating !== undefined) and.push({ ratingAverage: { gte: minRating } });
  if (maxPriceLevel !== undefined) and.push({ OR: [{ priceLevel: null }, { priceLevel: { lte: maxPriceLevel } }] });
  if (q) and.push({ OR: [
    { name: { contains: q, mode: "insensitive" } },
    { description: { contains: q, mode: "insensitive" } },
    { district: { contains: q, mode: "insensitive" } },
    { address: { contains: q, mode: "insensitive" } },
    { cuisineTags: { has: q.toLocaleLowerCase() } },
  ] });
  const where: Prisma.VenueWhereInput = { status: "APPROVED", category: category as "RESTAURANT" | "WEDDING_HALL" | "LOUNGE", ...(and.length ? { AND: and } : {}) };
  const orderBy: Prisma.VenueOrderByWithRelationInput[] = sort === "rating"
    ? [{ ratingAverage: "desc" as const }, { reviewCount: "desc" as const }]
    : sort === "popular"
      ? [{ reviewCount: "desc" as const }, { ratingAverage: "desc" as const }]
      : sort === "price"
        ? [{ priceLevel: "asc" as const }, { name: "asc" as const }]
        : sort === "newest"
          ? [{ createdAt: "desc" as const }]
          : [{ isVerified: "desc" as const }, { ratingAverage: "desc" as const }, { reviewCount: "desc" as const }];

  const [items, total] = await Promise.all([
    prisma.venue.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, slug: true, name: true, category: true, district: true, address: true,
        coverUrl: true, coverImageStatus: true, ratingAverage: true, reviewCount: true, cuisineTags: true, features: true,
        priceLevel: true, latitude: true, longitude: true,
      },
    }),
    prisma.venue.count({ where }),
  ]);
  return NextResponse.json({
    items: items.map(({ coverImageStatus, ...item }) => ({
      ...item,
      coverUrl: coverImageStatus === "APPROVED" ? item.coverUrl : null,
      ratingAverage: Number(item.ratingAverage),
      latitude: item.latitude === null ? null : Number(item.latitude),
      longitude: item.longitude === null ? null : Number(item.longitude),
    })),
    pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
    appliedFilters: { q: q || null, district: district || null, category, cuisine, features, minRating: minRating ?? null, maxPriceLevel: maxPriceLevel ?? null, sort },
  });
}
