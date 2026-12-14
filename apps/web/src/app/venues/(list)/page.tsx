import type { Metadata } from "next";
import { VenuesExplorer } from "@/components/VenuesExplorer";
import { listVenues } from "@/lib/api/server";
import { parseFilters, type SearchParams } from "@/lib/filters";
import type { DisplayCategory } from "@/lib/mockData";

export const metadata: Metadata = { title: "Explore Venues" };

const DISPLAY_CATEGORIES = new Set<DisplayCategory>([
  "WEDDING",
  "GARDEN",
  "HOTEL",
  "RESTAURANT",
  "LOUNGE",
  "SEASIDE",
]);

export default async function VenuesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const raw = await searchParams;
  const filters = parseFilters(raw);
  const { items } = await listVenues(filters);

  const rawType = Array.isArray(raw.type) ? raw.type[0] : raw.type;
  const initialDisplayCategory: "ALL" | DisplayCategory =
    rawType && DISPLAY_CATEGORIES.has(rawType as DisplayCategory)
      ? (rawType as DisplayCategory)
      : "ALL";

  const rawPrice = Array.isArray(raw.maxPrice) ? raw.maxPrice[0] : raw.maxPrice;
  const parsedPrice = rawPrice ? Number(rawPrice) : NaN;
  const initialMaxPriceAzn =
    Number.isFinite(parsedPrice) && parsedPrice >= 45 && parsedPrice <= 150
      ? Math.round(parsedPrice)
      : 150;

  return (
    <VenuesExplorer
      initialVenues={items}
      initialFilters={filters}
      initialDisplayCategory={initialDisplayCategory}
      initialMaxPriceAzn={initialMaxPriceAzn}
    />
  );
}
