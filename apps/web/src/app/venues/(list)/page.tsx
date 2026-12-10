import type { Metadata } from "next";
import Link from "next/link";
import { FilterForm } from "@/components/FilterForm";
import { VenueCardView } from "@/components/VenueCardView";
import { listVenues } from "@/lib/api/server";
import { getFilterValidationErrors, getUnknownDistrict, parseFilters, type SearchParams } from "@/lib/filters";
import { todayInBaku } from "@/lib/format";

export const metadata: Metadata = { title: "Məkanlar" };

export default async function VenuesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const today = todayInBaku();
  const filters = parseFilters(params, today);
  const validationErrors = getFilterValidationErrors(params, today);
  const unknownDistrict = getUnknownDistrict(params);
  const { items, page, pageSize, total } = await listVenues(filters);
  const pages = Math.ceil(total / pageSize);
  const href = (target: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page: target })) if (v !== undefined) params.set(k, String(v));
    return `/venues?${params}`;
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Məkanlar</h1>
      <FilterForm key={JSON.stringify(filters)} values={filters} validationErrors={validationErrors} />
      {unknownDistrict && (
        <p role="status">“{unknownDistrict}” rayonu siyahıda yoxdur. Bütün rayonlar göstərilir.</p>
      )}
      {items.length === 0 ? (
        <p>Bu filtrlərə uyğun məkan tapılmadı. <Link href="/venues" className="underline">Filtrləri sıfırla</Link></p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((venue) => <li key={venue.id}><VenueCardView venue={venue} /></li>)}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Səhifələr" className="flex gap-4">
          {page > 1 && <Link href={href(page - 1)}>← Əvvəlki</Link>}
          <span>{page} / {pages}</span>
          {page < pages && <Link href={href(page + 1)}>Növbəti →</Link>}
        </nav>
      )}
    </div>
  );
}
