"use client";

import Image from "next/image";
import Link from "next/link";
import type { VenueCard } from "@/lib/api/server";
import { formatWholeAzn } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { VENUE_META } from "@/lib/mockData";
import { useApp } from "./AppProvider";
import { RATINGS_ARE_DEMO } from "@/lib/demo";

export function VenueCardView({ venue }: { venue: VenueCard }) {
  const { lang, favoriteIds, toggleFavorite, compareIds, toggleCompare } = useApp();
  const meta = VENUE_META[venue.id];
  const isFav = favoriteIds.includes(venue.id);
  const isCompared = compareIds.includes(venue.id);

  const categoryText = meta
    ? pickLang(lang, {
        az: meta.categoryLabelAz,
        en: meta.categoryLabelEn,
        ru: meta.categoryLabelRu,
      })
    : venue.category;

  const badgeText = meta
    ? pickLang(lang, {
        az: meta.badgeAz,
        en: meta.badge,
        ru: meta.badgeRu,
      })
    : null;

  return (
    <div className="group flex flex-col">
      <div className="relative overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800">
        <Link href={`/venues/${venue.id}`} className="block">
          <Image
            src={venue.coverUrl}
            alt={venue.name}
            width={800}
            height={560}
            unoptimized
            className="aspect-[16/11] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </Link>

        {/* Top-left editorial tag */}
        {badgeText && (
          <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-xs backdrop-blur-xs dark:bg-slate-900/90 dark:text-slate-100">
            {meta?.badgeIcon === "sparkle" && <span className="text-[#C98620]">✦</span>}
            {badgeText}
          </span>
        )}

        {/* Top-right favorite button */}
        <button
          type="button"
          onClick={() => toggleFavorite(venue.id)}
          aria-label={isFav ? pickLang(lang, { az: "Seçilmişlərdən çıxar", en: "Remove from saved", ru: "Убрать из избранного" }) : pickLang(lang, { az: "Seçilmişlərə əlavə et", en: "Save venue", ru: "Добавить в избранное" })}
          aria-pressed={isFav}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-slate-600 shadow-xs transition hover:scale-105 hover:text-rose-500 dark:bg-slate-900/90 dark:text-slate-200"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill={isFav ? "#e11d48" : "none"}
            stroke={isFav ? "#e11d48" : "currentColor"}
            strokeWidth="2"
          >
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
        </button>

        {/* Bottom-right Compare toggle button */}
        <button
          type="button"
          onClick={() => toggleCompare(venue.id)}
          aria-pressed={isCompared}
          className={`absolute bottom-3 right-3 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-xs transition opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 ${
            isCompared
              ? "bg-[#153375] text-white"
              : "bg-white/90 text-slate-700 opacity-0 group-hover:opacity-100 focus:opacity-100 dark:bg-slate-900/90 dark:text-slate-200"
          }`}
        >
          {isCompared
            ? pickLang(lang, { az: "✓ Müqayisədə", en: "✓ In Compare", ru: "✓ В сравнении" })
            : pickLang(lang, { az: "+ Müqayisə", en: "+ Compare", ru: "+ Сравнить" })}
        </button>
      </div>

      {/* Metadata below image */}
      <Link href={`/venues/${venue.id}`} className="mt-3 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold text-[15px] leading-snug text-slate-900 group-hover:text-[#153375] dark:text-white dark:group-hover:text-[#F2B84B]">
            {venue.name}
          </h3>
          <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <span className="text-[#F59E0B]">★</span>
            {venue.rating.toFixed(1)}
            <span className="font-normal text-slate-400">({venue.reviewCount})</span> {RATINGS_ARE_DEMO && <span className="text-[10px] font-medium uppercase text-slate-400">demo</span>}
          </span>
        </div>

        <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-slate-400">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          <span>
            {venue.district},{" "}
            {pickLang(lang, { az: "Bakı", en: "Baku", ru: "Баку" })}
          </span>
        </p>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {categoryText} ·{" "}
          {pickLang(lang, {
            az: `${venue.maxCapacity} qonağadək`,
            en: `Up to ${venue.maxCapacity} guests`,
            ru: `До ${venue.maxCapacity} гостей`,
          })}
        </p>

        <p className="pt-0.5 text-sm">
          <span className="font-bold text-[#153375] dark:text-[#F2B84B]">
            {formatWholeAzn(venue.minPerPerson)}
          </span>{" "}
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {pickLang(lang, { az: "/ nəfər", en: "/ person", ru: "/ чел." })}
          </span>
        </p>
      </Link>
    </div>
  );
}
