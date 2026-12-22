"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { VenueCard } from "@/lib/api/server";
import { formatWholeAzn } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { VENUE_META } from "@/lib/mockData";
import { useApp } from "./AppProvider";
import { RATINGS_ARE_DEMO } from "@/lib/demo";

interface InteractiveBakuMapProps {
  venues: VenueCard[];
  tall?: boolean;
}

const DISTANCE_OPTIONS = [
  { key: "all", labelEn: "All", labelAz: "Hamısı", labelRu: "Все", maxKm: Infinity },
  { key: "2", labelEn: "2 km", labelAz: "2 km", labelRu: "2 км", maxKm: 2 },
  { key: "4", labelEn: "4 km", labelAz: "4 km", labelRu: "4 км", maxKm: 4 },
  { key: "6", labelEn: "6 km", labelAz: "6 km", labelRu: "6 км", maxKm: 6 },
] as const;

export function InteractiveBakuMap({ venues, tall = false }: InteractiveBakuMapProps) {
  const { lang, dark, notify } = useApp();
  const [distanceKey, setDistanceKey] = useState<"all" | "2" | "4" | "6">("all");
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [usingUserLocation, setUsingUserLocation] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);

  const maxKm = DISTANCE_OPTIONS.find((d) => d.key === distanceKey)?.maxKm ?? Infinity;

  const filtered = useMemo(() => {
    return venues
      .filter((v) => (VENUE_META[v.id]?.distanceKm ?? 10) <= maxKm)
      .sort((a, b) => (VENUE_META[a.id]?.distanceKm ?? 99) - (VENUE_META[b.id]?.distanceKm ?? 99));
  }, [venues, maxKm]);

  const selectedVenue = useMemo(
    () => filtered.find((v) => v.id === selectedId) ?? null,
    [filtered, selectedId],
  );

  const handleUseLocation = () => {
    setUsingUserLocation(true);
    setDistanceKey("6");
    notify(
      pickLang(lang, {
        az: "Bakı mərkəzinə yaxın məkanlar göstərilir",
        en: "Centered near central Baku — showing closest venues",
        ru: "Центр Баку — показаны ближайшие площадки",
      }),
    );
  };

  const scrollStrip = (dir: number) => {
    stripRef.current?.scrollBy({ left: dir * 240, behavior: "smooth" });
  };

  return (
    <div className="space-y-3">
      {/* Distance filter pills + Use my location */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {DISTANCE_OPTIONS.map((opt) => {
            const active = distanceKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDistanceKey(opt.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#153375] text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                {pickLang(lang, { az: opt.labelAz, en: opt.labelEn, ru: opt.labelRu })}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleUseLocation}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            usingUserLocation
              ? "border-[#153375] bg-[#EEF3FC] text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          }`}
        >
          {pickLang(lang, { az: "Mənim konumum", en: "Use my location", ru: "Моё местоположение" })}
        </button>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {filtered.length}{" "}
        {pickLang(lang, {
          az: "məkan yaxınlıqda · Bakı mərkəzindən məsafə",
          en: "venues nearby · Distances from central Baku",
          ru: "площадок рядом · Расстояние от центра Баку",
        })}
      </p>

      {/* Interactive Baku Map Canvas */}
      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 shadow-xs dark:border-slate-800 ${
          dark ? "bg-[#0f2238]" : "bg-[#BBDDF3]"
        } ${tall ? "h-[430px] sm:h-[480px]" : "h-[360px]"}`}
      >
        <div
          className="relative h-full w-full transition-transform duration-300 ease-out"
          style={{ transform: `scale(${zoom})`, transformOrigin: "48% 58%" }}
        >
          <svg
            viewBox="0 0 800 520"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full select-none"
            aria-label="Map of Baku and Absheron Peninsula"
          >
            {/* Caspian Sea */}
            <rect width="800" height="520" fill={dark ? "#0f2942" : "#B6DBF2"} />

            {/* Absheron Peninsula Landmass */}
            <path
              d="M0 0 L480 0 C510 55 560 95 625 145 C685 190 730 225 715 268 C685 288 640 272 605 285 C565 300 545 335 490 342 C445 348 415 322 385 342 C360 358 345 395 310 422 C260 455 210 480 155 520 L0 520 Z"
              fill={dark ? "#1e293b" : "#EFECE5"}
            />

            {/* Urban Baku texture blocks */}
            <g fill={dark ? "#263449" : "#E5E1D8"}>
              <ellipse cx="365" cy="308" rx="75" ry="42" />
              <ellipse cx="265" cy="245" rx="45" ry="30" />
              <ellipse cx="520" cy="215" rx="65" ry="35" />
            </g>

            {/* Green Parks & Gardens */}
            <g fill={dark ? "#1e3a2f" : "#CDE5C4"} opacity="0.85">
              <ellipse cx="348" cy="318" rx="18" ry="12" />
              <ellipse cx="430" cy="285" rx="16" ry="10" />
              <ellipse cx="545" cy="215" rx="22" ry="14" />
            </g>

            {/* Major Highways & Arterial Roads */}
            <g fill="none" stroke={dark ? "#334155" : "#FFFFFF"} strokeWidth="4" strokeLinecap="round">
              <path d="M120 40 L260 190 L355 295 L425 302 L585 215" />
              <path d="M180 510 L295 385 L355 295 L435 155 L465 95" />
              <path d="M220 265 L355 295 L490 275" />
            </g>
            <g fill="none" stroke={dark ? "#7c4a46" : "#F4A89F"} strokeWidth="2.2" strokeLinecap="round">
              <path d="M170 495 L292 380 L355 295 L580 218" />
              <path d="M250 180 L355 295 L445 145" />
            </g>

            {/* Distance Ring Indicator */}
            {distanceKey !== "all" && (
              <circle
                cx="368"
                cy="310"
                r={distanceKey === "2" ? 46 : distanceKey === "4" ? 78 : 112}
                fill={dark ? "#F2B84B" : "#153375"}
                fillOpacity="0.08"
                stroke={dark ? "#F2B84B" : "#153375"}
                strokeOpacity="0.4"
                strokeDasharray="5 5"
                strokeWidth="1.5"
              />
            )}

            {/* Central Baku Pulse */}
            <circle cx="368" cy="310" r="6" fill="#153375" stroke="#FFFFFF" strokeWidth="2" />

            {/* Map Labels */}
            <g fill={dark ? "#94a3b8" : "#64748B"} fontSize="12" fontFamily="sans-serif" fontWeight="600">
              <text x="145" y="102">Sumqayıt</text>
              <text x="235" y="232">Xırdalan</text>
              <text x="315" y="218">Binəqədi</text>
              <text x="382" y="328" fill={dark ? "#e2e8f0" : "#334155"}>Bakı</text>
              <text x="225" y="425">Lökbatan</text>
              <text x="580" y="195">Mərdəkan</text>
              <text x="695" y="255" fontSize="11" fill={dark ? "#94a3b8" : "#475569"}>Pirallahı</text>
            </g>
          </svg>

          {/* Price Markers */}
          {filtered.map((v) => {
            const meta = VENUE_META[v.id];
            if (!meta) return null;
            const isSelected = selectedVenue?.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedId(v.id)}
                style={{ left: `${meta.mapX}%`, top: `${meta.mapY}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold shadow-md transition-all ${
                  isSelected
                    ? "z-20 scale-110 bg-[#C98620] text-white ring-4 ring-white"
                    : "z-10 bg-[#153375] text-white ring-2 ring-[#F2B84B] hover:scale-105"
                }`}
              >
                <span>{Math.round(v.minPerPerson / 100)} ₼</span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="opacity-85">
                  <path d="M4 21V9l8-6 8 6v12h-5v-7H9v7H4z" />
                </svg>
              </button>
            );
          })}
        </div>

        {/* Zoom Controls */}
        <div className="absolute right-3 top-3 z-20 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(1))))}
            aria-label="Zoom in"
            className="flex h-8 w-8 items-center justify-center border-b border-slate-200 text-base font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.2).toFixed(1))))}
            aria-label="Zoom out"
            className="flex h-8 w-8 items-center justify-center text-base font-bold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            −
          </button>
        </div>

        {/* Bottom-right attribution */}
        <div className="absolute bottom-2 right-2 rounded bg-white/85 px-2 py-0.5 text-[10px] text-slate-600 backdrop-blur-xs dark:bg-slate-900/85 dark:text-slate-300">
          İS-TAG Map · Baku Bay
        </div>
      </div>

      {/* Horizontal Scrollable Venue Distance Chips */}
      <div className="space-y-1.5">
        <div ref={stripRef} className="thin-track flex gap-2 overflow-x-auto pb-2">
          {filtered.map((v) => {
            const meta = VENUE_META[v.id];
            const active = selectedVenue?.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedId(v.id)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs transition ${
                  active
                    ? "border-[#153375] bg-[#153375] text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                }`}
              >
                <span className="font-semibold">{v.name}</span>{" "}
                <span className={active ? "text-white/80" : "text-slate-400"}>
                  {meta?.distanceKm.toFixed(1)} km
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <button
            type="button"
            onClick={() => scrollStrip(-1)}
            aria-label="Scroll venues left"
            className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            ◀
          </button>
          <button
            type="button"
            onClick={() => scrollStrip(1)}
            aria-label="Scroll venues right"
            className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            ▶
          </button>
        </div>
      </div>

      {/* Selected Venue Card or Prompt Banner */}
      {selectedVenue ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-[#153375]/25 bg-[#F2F6FF] p-3.5 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <Image
              src={selectedVenue.coverUrl}
              alt={selectedVenue.name}
              width={80}
              height={60}
              unoptimized
              className="h-14 w-20 rounded-lg object-cover shrink-0"
            />
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{selectedVenue.name}</h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {VENUE_META[selectedVenue.id]?.address} · {VENUE_META[selectedVenue.id]?.distanceKm.toFixed(1)} km
              </p>
              <p className="text-xs font-bold text-[#153375] dark:text-[#F2B84B] mt-0.5">
                {formatWholeAzn(selectedVenue.minPerPerson)}{" "}
                {pickLang(lang, { az: "/ nəfər", en: "/ person", ru: "/ чел." })} · ★ {selectedVenue.rating.toFixed(1)} {RATINGS_ARE_DEMO && <span className="text-[10px] font-medium uppercase text-slate-400">demo</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              type="button"
              onClick={() =>
                notify(
                  pickLang(lang, {
                    az: `${selectedVenue.name} ünvanı: ${VENUE_META[selectedVenue.id]?.address}`,
                    en: `Directions: ${VENUE_META[selectedVenue.id]?.address}`,
                    ru: `Адрес: ${VENUE_META[selectedVenue.id]?.address}`,
                  }),
                )
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {pickLang(lang, { az: "İstiqamət", en: "Directions", ru: "Маршрут" })}
            </button>
            <Link
              href={`/venues/${selectedVenue.id}`}
              className="rounded-lg bg-[#153375] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
            >
              {pickLang(lang, { az: "Ətraflı →", en: "View venue →", ru: "Подробнее →" })}
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-[#EEF3FC] px-4 py-3 text-xs font-medium text-[#153375] dark:bg-slate-900 dark:text-slate-300">
          {pickLang(lang, {
            az: "Detallar və istiqamət üçün xəritədəki işarəyə və ya məkan adına toxunun.",
            en: "Tap a marker or venue name to see details and directions.",
            ru: "Нажмите на метку или название площадки, чтобы увидеть детали.",
          })}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-slate-400">
        {pickLang(lang, {
          az: "Demo məkan məlumatları: koordinatlar və ünvanlar nümunə təyinat nöqtələridir. Səyahətdən əvvəl məkanla dəqiqləşdirin.",
          en: "Demo venue data: coordinates and addresses are sample destinations, not verified venue entrances. Confirm with the venue before travelling.",
          ru: "Демо-данные: координаты и адреса носят ознакомительный характер. Уточняйте детали у площадки заранее.",
        })}
      </p>
    </div>
  );
}
