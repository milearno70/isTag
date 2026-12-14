"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { VenueCard, VenueQuery } from "@/lib/api/server";
import { listFirestoreHallBlocksByDate } from "@/lib/firestoreRepo";
import { defaultFutureDate } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { VENUE_META, type DisplayCategory } from "@/lib/mockData";
import { useApp } from "./AppProvider";
import { InteractiveBakuMap } from "./InteractiveBakuMap";
import { SearchBar } from "./SearchBar";
import { VenueCardView } from "./VenueCardView";

interface VenuesExplorerProps {
  initialVenues: VenueCard[];
  initialFilters: VenueQuery;
  initialDisplayCategory?: "ALL" | DisplayCategory;
  initialMaxPriceAzn?: number;
}

const CATEGORY_SELECT: {
  value: "ALL" | DisplayCategory;
  labelEn: string;
  labelAz: string;
  labelRu: string;
}[] = [
  { value: "ALL", labelEn: "All venues", labelAz: "Bütün məkanlar", labelRu: "Все площадки" },
  { value: "WEDDING", labelEn: "Wedding venues", labelAz: "Şadlıq sarayları", labelRu: "Банкетные залы" },
  { value: "GARDEN", labelEn: "Gardens & outdoor", labelAz: "Bağ və açıq məkan", labelRu: "Сад и открытый воздух" },
  { value: "HOTEL", labelEn: "Hotels & ballrooms", labelAz: "Otel və banket zalları", labelRu: "Отели и залы" },
  { value: "RESTAURANT", labelEn: "Restaurants", labelAz: "Restoranlar", labelRu: "Рестораны" },
  { value: "LOUNGE", labelEn: "Lounges", labelAz: "Lounge məkanlar", labelRu: "Лаунж-бары" },
  { value: "SEASIDE", labelEn: "Seaside venue", labelAz: "Dənizkənarı", labelRu: "У моря" },
];

export function VenuesExplorer({
  initialVenues,
  initialFilters,
  initialDisplayCategory = "ALL",
  initialMaxPriceAzn = 150,
}: VenuesExplorerProps) {
  const router = useRouter();
  const { lang } = useApp();
  const [showMap, setShowMap] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | DisplayCategory>(
    initialDisplayCategory,
  );
  const [maxPriceAzn, setMaxPriceAzn] = useState<number>(initialMaxPriceAzn);
  const [blockedHallIds, setBlockedHallIds] = useState<string[]>([]);

  const syncUrlParams = useCallback(
    (nextCat: "ALL" | DisplayCategory, nextMaxPrice: number) => {
      const params = new URLSearchParams();
      if (initialFilters.district) params.set("district", initialFilters.district);
      if (initialFilters.date) params.set("date", initialFilters.date);
      if (initialFilters.guests) params.set("guests", String(initialFilters.guests));
      if (initialFilters.category) params.set("category", initialFilters.category);
      if (nextCat !== "ALL") params.set("type", nextCat);
      if (nextMaxPrice < 150) params.set("maxPrice", String(nextMaxPrice));
      const qs = params.toString();
      router.replace(qs ? `/venues?${qs}` : "/venues", { scroll: false });
    },
    [initialFilters.category, initialFilters.date, initialFilters.district, initialFilters.guests, router],
  );

  useEffect(() => {
    const filterDate = initialFilters.date;
    if (!filterDate) {
      return;
    }
    let cancelled = false;
    listFirestoreHallBlocksByDate(filterDate)
      .then((blocks) => {
        if (!cancelled) {
          setBlockedHallIds(blocks.map((b) => b.hallId));
        }
      })
      .catch(() => {
        if (!cancelled) setBlockedHallIds([]);
      });
    return () => {
      cancelled = true;
    };
  }, [initialFilters.date]);

  const blockedSet = useMemo(
    () => (initialFilters.date ? new Set(blockedHallIds) : new Set<string>()),
    [initialFilters.date, blockedHallIds],
  );

  const filteredVenues = useMemo(() => {
    return initialVenues.filter((v) => {
      const meta = VENUE_META[v.id];
      const matchesCat = selectedCategory === "ALL" || meta?.displayCategory === selectedCategory;
      const matchesPrice = Math.round(v.minPerPerson / 100) <= maxPriceAzn;
      const allHallsBlocked =
        Boolean(initialFilters.date) &&
        Boolean(meta?.halls?.length) &&
        meta.halls.every((h) => blockedSet.has(h.id));
      return matchesCat && matchesPrice && !allHallsBlocked;
    });
  }, [initialVenues, selectedCategory, maxPriceAzn, initialFilters.date, blockedSet]);

  const resetAll = () => {
    setSelectedCategory("ALL");
    setMaxPriceAzn(150);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">
          {pickLang(lang, { az: "Məkanları kəşf et", en: "Explore venues", ru: "Все площадки" })}
        </span>
      </nav>

      {/* Top Search Bar */}
      <div className="mt-4">
        <SearchBar
          key={`${initialFilters.district ?? ""}:${initialFilters.date ?? ""}:${initialFilters.guests ?? ""}`}
          defaultLocation={initialFilters.district ?? "Baku, Azerbaijan"}
          defaultDate={initialFilters.date ?? defaultFutureDate(7)}
          defaultGuests={initialFilters.guests ?? 150}
        />
      </div>

      {/* Heading + Map Toggle */}
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, {
              az: "HEKAYƏNİZ ÜÇÜN MƏKAN",
              en: "A SPACE FOR YOUR STORY",
              ru: "ПЛОЩАДКА ДЛЯ ВАШЕЙ ИСТОРИИ",
            })}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            {filteredVenues.length}{" "}
            {pickLang(lang, {
              az: "Bakıda gözəl məkan",
              en: "beautiful venues in Baku",
              ru: "красивых площадок в Баку",
            })}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowMap((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          <span>
            {showMap
              ? pickLang(lang, { az: "Xəritəni gizlət", en: "Hide map", ru: "Скрыть карту" })
              : pickLang(lang, { az: "Xəritəni göstər", en: "Show map", ru: "Показать карту" })}
          </span>
        </button>
      </div>

      {/* Filter Controls Row */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <span className="text-slate-500" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="21" x2="4" y2="14" />
            <line x1="4" y1="10" x2="4" y2="3" />
            <line x1="12" y1="21" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12" y2="3" />
            <line x1="20" y1="21" x2="20" y2="16" />
            <line x1="20" y1="12" x2="20" y2="3" />
            <line x1="1" y1="14" x2="7" y2="14" />
            <line x1="9" y1="8" x2="15" y2="8" />
            <line x1="17" y1="16" x2="23" y2="16" />
          </svg>
        </span>

        <select
          aria-label="Category filter"
          value={selectedCategory}
          onChange={(e) => {
            const nextCat = e.target.value as "ALL" | DisplayCategory;
            setSelectedCategory(nextCat);
            syncUrlParams(nextCat, maxPriceAzn);
          }}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {CATEGORY_SELECT.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {pickLang(lang, { az: opt.labelAz, en: opt.labelEn, ru: opt.labelRu })}
            </option>
          ))}
        </select>

        <div className="flex h-9 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <span>
            {pickLang(lang, {
              az: `${maxPriceAzn} ₼-dək / nəfər`,
              en: `Up to ${maxPriceAzn} ₼ / person`,
              ru: `До ${maxPriceAzn} ₼ / чел.`,
            })}
          </span>
          <input
            type="range"
            min={45}
            max={150}
            step={5}
            value={maxPriceAzn}
            onChange={(e) => {
              const nextPrice = Number(e.target.value);
              setMaxPriceAzn(nextPrice);
              syncUrlParams(selectedCategory, nextPrice);
            }}
            aria-label="Max price per person"
            className="w-24 accent-[#153375]"
          />
        </div>

        {(selectedCategory !== "ALL" ||
          maxPriceAzn < 150 ||
          initialFilters.district ||
          initialFilters.date ||
          initialFilters.guests) && (
          <Link
            href="/venues"
            onClick={resetAll}
            className="text-xs font-bold text-[#153375] hover:underline dark:text-[#F2B84B]"
          >
            {pickLang(lang, { az: "Filtrləri sıfırla", en: "Reset filters", ru: "Сбросить фильтры" })}
          </Link>
        )}
      </div>

      {/* Main Split Content: Cards Grid + Interactive Map */}
      <div className={`mt-6 grid gap-8 ${showMap ? "lg:grid-cols-[1.08fr_0.92fr]" : "grid-cols-1"}`}>
        <div>
          {filteredVenues.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {pickLang(lang, {
                  az: "Bu filtrlərə uyğun məkan tapılmadı.",
                  en: "No venues match these filters.",
                  ru: "По этим фильтрам площадки не найдены.",
                })}
              </p>
              <Link
                href="/venues"
                onClick={resetAll}
                className="mt-3 inline-block rounded-lg bg-[#153375] px-4 py-2 text-xs font-semibold text-white"
              >
                {pickLang(lang, { az: "Filtrləri sıfırla", en: "Reset filters", ru: "Сбросить фильтры" })}
              </Link>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 ${
                showMap ? "" : "lg:grid-cols-3"
              }`}
            >
              {filteredVenues.map((venue) => (
                <VenueCardView key={venue.id} venue={venue} />
              ))}
            </div>
          )}
        </div>

        {showMap && (
          <aside className="lg:sticky lg:top-28 lg:self-start">
            <InteractiveBakuMap venues={filteredVenues} />
          </aside>
        )}
      </div>
    </div>
  );
}
