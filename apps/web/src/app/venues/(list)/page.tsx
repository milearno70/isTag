import type { Metadata } from "next";
import { VenuesExplorer } from "@/components/VenuesExplorer";
import { listVenues } from "@/lib/api/server";
import { parseFilters, type SearchParams } from "@/lib/filters";

export const metadata: Metadata = { title: "Explore Venues" };

export default async function VenuesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseFilters(await searchParams);
  const { items } = await listVenues(filters);

  return <VenuesExplorer initialVenues={items} initialFilters={filters} />;
}
