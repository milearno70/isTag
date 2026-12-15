"use client";

import Image from "next/image";
import Link from "next/link";
import type { components } from "@/lib/api/schema";
import { pickLang } from "@/lib/i18n";
import type { VenueRichMeta } from "@/lib/mockData";
import { useApp } from "./AppProvider";
import { MenuCalculator } from "./MenuCalculator";

type Venue = components["schemas"]["Venue"];
type Menu = components["schemas"]["Menu"];

interface VenueDetailViewProps {
  venue: Venue;
  menu: Menu;
  meta?: VenueRichMeta;
}

export function VenueDetailView({ venue, menu, meta }: VenueDetailViewProps) {
  const { lang } = useApp();

  const badgeLabel = meta
    ? pickLang(lang, {
        az: meta.badgeAz,
        en: meta.badge,
        ru: meta.badgeRu,
      })
    : null;

  const categoryLabel = meta
    ? pickLang(lang, {
        az: meta.categoryLabelAz,
        en: meta.categoryLabelEn,
        ru: meta.categoryLabelRu,
      })
    : venue.category;

  const cateringValue =
    meta?.catering === "In-house menu"
      ? pickLang(lang, { az: "Daxili mətbəx", en: "In-house menu", ru: "Собственная кухня" })
      : meta?.catering ?? pickLang(lang, { az: "Daxili mətbəx", en: "In-house menu", ru: "Собственная кухня" });

  const parkingValue =
    meta?.parkingWifi === "Included"
      ? pickLang(lang, { az: "Daxildir", en: "Included", ru: "Включено" })
      : meta?.parkingWifi ?? pickLang(lang, { az: "Daxildir", en: "Included", ru: "Включено" });

  const outdoorValue =
    meta?.outdoorCeremony === "Included"
      ? pickLang(lang, { az: "Daxildir", en: "Included", ru: "Включено" })
      : pickLang(lang, { az: "Sorğu ilə", en: "On request", ru: "По запросу" });

  return (
    <article className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <Link href="/venues" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Məkanlar", en: "Venues", ru: "Площадки" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">{venue.name}</span>
      </nav>

      <header className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          {badgeLabel && (
            <span className="inline-block rounded-full bg-[#FFF8EB] px-3 py-1 text-[11px] font-bold text-[#C98620] dark:bg-amber-950/50 dark:text-[#F2B84B]">
              {badgeLabel}
            </span>
          )}
          <h1 className="mt-2 break-words text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {venue.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {categoryLabel} · {venue.address}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[#F59E0B]">★</span>
          <span className="text-slate-900 dark:text-white">{venue.rating.toFixed(1)}</span>
          <span className="font-normal text-slate-400">
            ({venue.reviewCount}{" "}
            {pickLang(lang, { az: "rəy", en: "reviews", ru: "отзывов" })})
          </span>
        </div>
      </header>

      {/* Hall Galleries */}
      <div className="mt-8 space-y-8">
        {venue.halls.map((hall) => (
          <section key={hall.id} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{hall.name}</h2>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {pickLang(lang, {
                  az: `${hall.capacity} nəfərə qədər`,
                  en: `Up to ${hall.capacity} guests`,
                  ru: `До ${hall.capacity} гостей`,
                })}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {hall.photos.map((src, i) => (
                <div
                  key={i}
                  className={`overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800 ${
                    i === 0 ? "sm:col-span-2 sm:row-span-2" : ""
                  }`}
                >
                  <Image
                    src={src}
                    alt={`${hall.name} — ${i + 1}`}
                    width={800}
                    height={520}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          </section>
        ))}

        {/* Description & Amenities */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Məkan haqqında", en: "About this space", ru: "О площадке" })}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {venue.description}
          </p>
          <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 text-xs sm:grid-cols-3 dark:border-slate-800">
            <div>
              <dt className="text-slate-400">
                {pickLang(lang, { az: "Keterinq", en: "Catering", ru: "Кейтеринг" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">{cateringValue}</dd>
            </div>
            <div>
              <dt className="text-slate-400">
                {pickLang(lang, { az: "Parkinq və Wi-Fi", en: "Parking & Wi-Fi", ru: "Парковка и Wi-Fi" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">{parkingValue}</dd>
            </div>
            <div>
              <dt className="text-slate-400">
                {pickLang(lang, { az: "Açıq hava mərasimi", en: "Outdoor ceremony", ru: "Выездная церемония" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">{outdoorValue}</dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Interactive Menu Constructor + Server Quote Verifier */}
      <MenuCalculator venue={venue} menu={menu} />
    </article>
  );
}
