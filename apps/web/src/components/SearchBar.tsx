"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { defaultFutureDate, todayInBaku } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { useApp } from "./AppProvider";

interface SearchBarProps {
  defaultLocation?: string;
  defaultDate?: string;
  defaultGuests?: number;
  className?: string;
}

const DISTRICTS = [
  "Baku, Azerbaijan",
  "Badamdar",
  "Mardakan",
  "Yasamal",
  "Nardaran",
  "Nasimi",
  "Khatai",
];

export function SearchBar({
  defaultLocation = "Baku, Azerbaijan",
  defaultDate,
  defaultGuests = 150,
  className = "",
}: SearchBarProps) {
  const router = useRouter();
  const { lang } = useApp();
  const fallbackDate = defaultFutureDate(7);
  const [location, setLocation] = useState(defaultLocation || "Baku, Azerbaijan");
  const [date, setDate] = useState(defaultDate || fallbackDate);
  const [guests, setGuests] = useState<string>(defaultGuests ? String(defaultGuests) : "150");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (location && location !== "Baku, Azerbaijan") {
      params.set("district", location);
    }
    if (date) params.set("date", date);
    if (guests && Number(guests) > 0) params.set("guests", guests);
    const qs = params.toString();
    router.push(qs ? `/venues?${qs}` : "/venues");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-[0_14px_38px_-12px_rgba(15,23,42,0.18)] dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <div className="grid grid-cols-1 items-center gap-2 md:grid-cols-[1.2fr_1fr_1fr_auto]">
        {/* Location */}
        <label className="flex items-center gap-3 rounded-xl px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 md:border-r md:border-slate-200 dark:md:border-slate-800 cursor-pointer">
          <span className="shrink-0 text-[#C98620]" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-medium text-slate-400">
              {pickLang(lang, { az: "Məkan", en: "Location", ru: "Локация" })}
            </span>
            <select
              name="district"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
            >
              {DISTRICTS.map((d) => (
                <option key={d} value={d} className="dark:bg-slate-900">
                  {d}
                </option>
              ))}
            </select>
          </span>
        </label>

        {/* Event Date */}
        <label className="flex items-center gap-3 rounded-xl px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 md:border-r md:border-slate-200 dark:md:border-slate-800 cursor-pointer">
          <span className="shrink-0 text-[#C98620]" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-medium text-slate-400">
              {pickLang(lang, { az: "Tədbir tarixi", en: "Event date", ru: "Дата события" })}
            </span>
            <input
              type="date"
              name="date"
              min={todayInBaku()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
            />
          </span>
        </label>

        {/* Guests */}
        <label className="flex items-center gap-3 rounded-xl px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
          <span className="shrink-0 text-[#C98620]" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-medium text-slate-400">
              {pickLang(lang, { az: "Qonaq sayı", en: "Number of guests", ru: "Кол-во гостей" })}
            </span>
            <input
              type="number"
              name="guests"
              min={1}
              max={9999}
              step={1}
              required
              inputMode="numeric"
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
              className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-[#153375] dark:text-slate-100"
            />
          </span>
        </label>

        {/* Submit */}
        <button
          type="submit"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#153375] px-6 text-sm font-semibold text-white transition hover:bg-[#0E265A] active:scale-[0.99]"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <span>{pickLang(lang, { az: "Məkan tap", en: "Find a venue", ru: "Найти площадку" })}</span>
        </button>
      </div>
    </form>
  );
}
