"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { RATINGS_ARE_DEMO } from "@/lib/demo";

type VenueResult = {
  id: string;
  slug: string;
  name: string;
  category: string;
  district: string;
  address: string;
  coverUrl: string | null;
  ratingAverage: number;
  reviewCount: number;
  cuisineTags: string[];
  features: string[];
  priceLevel: number | null;
  isVerified: boolean;
};

export function RestaurantDiscovery() {
  const [q, setQ] = useState("");
  const [district, setDistrict] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [feature, setFeature] = useState("");
  const [minRating, setMinRating] = useState("");
  const [maxPriceLevel, setMaxPriceLevel] = useState("");
  const [sort, setSort] = useState("recommended");
  const [applied, setApplied] = useState({ q: "", district: "", cuisine: "", feature: "", minRating: "", maxPriceLevel: "", sort: "recommended" });
  const [items, setItems] = useState<VenueResult[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage = 1) => {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ category: "RESTAURANT", page: String(nextPage), pageSize: "12", sort: applied.sort });
      if (applied.q) params.set("q", applied.q);
      if (applied.district) params.set("district", applied.district);
      if (applied.cuisine) params.set("cuisine", applied.cuisine);
      if (applied.feature) params.set("features", applied.feature);
      if (applied.minRating) params.set("minRating", applied.minRating);
      if (applied.maxPriceLevel) params.set("maxPriceLevel", applied.maxPriceLevel);
      const response = await fetch(`/api/v1/discover?${params.toString()}`, { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "Restoranları yükləmək mümkün olmadı.");
      setItems(data.items ?? []);
      setTotal(data.pagination?.total ?? 0);
      setPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xəta baş verdi.");
      setItems([]);
      setTotal(0);
    } finally {
      setBusy(false);
    }
  }, [applied]);

  useEffect(() => { void Promise.resolve().then(() => load(1)); }, [load]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied({ q: q.trim(), district: district.trim(), cuisine: cuisine.trim(), feature: feature.trim(), minRating, maxPriceLevel, sort });
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">RESTAURANT DISCOVERY</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Restoran tap</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Mətbəx, rayon, reytinq və imkanlara görə axtarın.</p>
      </div>

      <form onSubmit={submit} className="mb-8 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-4">
        <label htmlFor="restaurant-search" className="sr-only">Restoran, mətbəx və ya söz</label>
        <input id="restaurant-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Restoran, mətbəx və ya söz" className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700" />
        <label htmlFor="restaurant-district" className="sr-only">Rayon</label>
        <input id="restaurant-district" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="Rayon (məs. Nəsimi)" className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700" />
        <label htmlFor="restaurant-cuisine" className="sr-only">Mətbəx</label>
        <input id="restaurant-cuisine" value={cuisine} onChange={(e) => setCuisine(e.target.value)} placeholder="Mətbəx etiketi (məs. Italian)" className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700" />
        <label htmlFor="restaurant-feature" className="sr-only">İmkan</label>
        <input id="restaurant-feature" value={feature} onChange={(e) => setFeature(e.target.value)} placeholder="İmkan (məs. terrace)" className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700" />
        <label htmlFor="restaurant-min-rating" className="sr-only">Minimum reytinq</label>
        <select id="restaurant-min-rating" value={minRating} onChange={(e) => setMinRating(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
          <option value="">Minimum reytinq</option><option value="3">3+</option><option value="4">4+</option><option value="4.5">4.5+</option>
        </select>
        <label htmlFor="restaurant-max-price" className="sr-only">Maksimum qiymət səviyyəsi</label>
        <select id="restaurant-max-price" value={maxPriceLevel} onChange={(e) => setMaxPriceLevel(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
          <option value="">Bütün qiymət səviyyələri</option><option value="1">₼</option><option value="2">₼₼</option><option value="3">₼₼₼</option><option value="4">₼₼₼₼</option>
        </select>
        <label htmlFor="restaurant-sort" className="sr-only">Nəticələri sırala</label>
        <select id="restaurant-sort" value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
          <option value="recommended">Tövsiyə olunan</option><option value="rating">Ən yüksək reytinq</option><option value="popular">Ən populyar</option><option value="price">Əvvəlcə ucuz</option><option value="newest">Ən yeni</option>
        </select>
        <button type="submit" className="rounded-xl bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1B3D82]">Axtar</button>
      </form>

      <div className="mb-4 flex items-center justify-between">
        <p role="status" aria-live="polite" className="text-sm text-slate-500">{busy ? "Axtarılır..." : `${total} restoran tapıldı`}</p>
      </div>
      {error && <p role="alert" className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{error}</p>}
      {!busy && !error && items.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Bu filtrlərə uyğun restoran tapılmadı.</p>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((venue) => (
          <article key={venue.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {venue.coverUrl ? <Link href={`/venues/${venue.id}`}><Image src={venue.coverUrl} alt={venue.name} width={800} height={500} unoptimized className="aspect-[16/10] w-full object-cover" /></Link> : <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800" />}
            <div className="p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold text-slate-900 dark:text-white">{venue.name}</h2>
                <span className="shrink-0 text-xs font-semibold text-amber-600">★ {venue.ratingAverage.toFixed(1)} ({venue.reviewCount}) {RATINGS_ARE_DEMO && <span className="text-[10px] font-medium uppercase text-slate-400">demo</span>}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{venue.district} · {venue.address}</p>
              {venue.isVerified && <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Təsdiqlənmiş restoran</span>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {venue.cuisineTags.slice(0, 3).map((tag) => <span key={tag} className="rounded-full bg-slate-100 px-2 py-1 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">{tag}</span>)}
                {venue.features.slice(0, 2).map((tag) => <span key={tag} className="rounded-full bg-[#F8F5EC] px-2 py-1 text-[10px] text-[#85652E] dark:bg-slate-800 dark:text-[#E7C78D]">{tag}</span>)}
              </div>
              <div className="mt-4 flex gap-2">
                <Link href={`/venues/${venue.id}`} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-center text-xs font-semibold dark:border-slate-700">Ətraflı</Link>
                <Link href={`/venues/${venue.id}/table-booking`} className="flex-1 rounded-lg bg-[#142D63] px-3 py-2 text-center text-xs font-semibold text-white">Masa bron et</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
      {total > 12 && (
        <div className="mt-8 flex justify-center gap-3">
          <button type="button" disabled={page <= 1 || busy} onClick={() => void load(page - 1)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-40 dark:border-slate-700">Əvvəlki</button>
          <span className="py-2 text-sm text-slate-500">{page} / {Math.ceil(total / 12)}</span>
          <button type="button" disabled={page >= Math.ceil(total / 12) || busy} onClick={() => void load(page + 1)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-40 dark:border-slate-700">Növbəti</button>
        </div>
      )}
    </main>
  );
}
