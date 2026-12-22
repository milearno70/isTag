"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LANG_OPTIONS, pickLang } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { BrandLogo } from "./BrandLogo";

export function SiteHeader() {
  const pathname = usePathname();
  const { lang, setLang, dark, toggleDark, compareIds, user } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langMenuOpen && !mobileOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (langMenuOpen && langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLangMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [langMenuOpen, mobileOpen]);

  const isHome = pathname === "/";
  const isVenues = pathname.startsWith("/venues");
  const isRestaurants = pathname.startsWith("/restaurants");
  const isMap = pathname.startsWith("/live-map");
  const isCompare = pathname.startsWith("/compare");
  const isReservations = pathname.startsWith("/reservations");
  const isPartner = pathname.startsWith("/partner");
  const isAdmin = pathname.startsWith("/admin");
  const isProfile = pathname.startsWith("/profile");
  const isAssistant = pathname.startsWith("/assistant");

  const t = {
    announcement: pickLang(lang, {
      az: "Qeyri-adi məkanlar. Unudulmaz anlar.",
      en: "Extraordinary places. Unforgettable moments.",
      ru: "Уникальные площадки. Незабываемые моменты.",
    }),
    announcementCta: pickLang(lang, {
      az: "Azərbaycanda ideal məkanınızı tapın ↗",
      en: "Find your perfect venue in Azerbaijan ↗",
      ru: "Найдите идеальную площадку в Азербайджане ↗",
    }),
    home: pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" }),
    venues: pickLang(lang, { az: "Məkanlar", en: "Venues", ru: "Площадки" }),
    restaurants: pickLang(lang, { az: "Restoranlar", en: "Restaurants", ru: "Рестораны" }),
    liveMap: pickLang(lang, { az: "Canlı Xəritə", en: "Live Map", ru: "Карта" }),
    compare: pickLang(lang, { az: "Müqayisə", en: "Compare", ru: "Сравнить" }),
    assistant: pickLang(lang, { az: "AI köməkçi", en: "AI assistant", ru: "AI-помощник" }),
    reservations: pickLang(lang, { az: "Bronlarım", en: "Bookings", ru: "Брони" }),
    partner: pickLang(lang, { az: "Partnyor Paneli", en: "Partner Panel", ru: "Партнёрам" }),
    admin: pickLang(lang, { az: "Super Admin", en: "Super Admin", ru: "Админ" }),
    profile: pickLang(lang, { az: "Profil", en: "Profile", ru: "Профиль" }),
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
      <div className="bg-[#0B1E4B] px-4 py-1.5 text-center text-[11px] sm:text-xs font-medium text-white">
        <span className="opacity-90">{t.announcement}</span>{" "}
        <Link href="/venues" className="ml-1 font-semibold text-[#F2B84B] hover:underline">
          {t.announcementCta}
        </Link>
      </div>

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        <BrandLogo />

        <nav aria-label="Primary" className="hidden lg:flex items-center gap-4 text-sm font-medium">
          <Link
            href="/"
            className={`py-1.5 transition-colors ${
              isHome
                ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {t.home}
          </Link>
          <Link
            href="/venues"
            className={`py-1.5 transition-colors ${
              isVenues
                ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {t.venues}
          </Link>
          <Link
            href="/restaurants"
            className={`py-1.5 transition-colors ${
              isRestaurants
                ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {t.restaurants}
          </Link>
          <Link
            href="/live-map"
            className={`rounded-lg px-3.5 py-1.5 transition-all ${
              isMap
                ? "border border-[#F2B84B] bg-[#FFF8EB] font-semibold text-[#153375] shadow-xs dark:bg-slate-900 dark:text-[#F2B84B]"
                : "border border-[#F2B84B]/80 text-[#153375] hover:bg-[#FFF8EB] dark:text-[#F2B84B] dark:hover:bg-slate-900"
            }`}
          >
            {t.liveMap}
          </Link>
          <Link
            href="/compare"
            className={`inline-flex items-center gap-1.5 py-1.5 transition-colors ${
              isCompare
                ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <span>{t.compare}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {compareIds.length}
            </span>
          </Link>
          <Link
            href="/assistant"
            className={`py-1.5 transition-colors ${
              isAssistant
                ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {t.assistant}
          </Link>
          {user && (
            <>
            <Link
              href="/waitlist"
              className={`py-1.5 transition-colors ${pathname.startsWith("/waitlist") ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white" : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}
            >
              {pickLang(lang, { az: "Gözləmə", en: "Waitlist", ru: "Лист ожидания" })}
            </Link>
            <Link
              href="/table-reservations"
              className={`py-1.5 transition-colors ${pathname.startsWith("/table-reservations") ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white" : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}
            >
              {pickLang(lang, { az: "Masa bronlarım", en: "Table bookings", ru: "Брони столов" })}
            </Link>
            <Link
              href="/reservations"
              className={`py-1.5 transition-colors ${
                isReservations
                  ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {t.reservations}
            </Link>
            </>
          )}
          {user?.role === "PARTNER" && (
            <Link
              href="/partner"
              className={`py-1.5 transition-colors ${
                isPartner
                  ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {t.partner}
            </Link>
          )}
          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              className={`py-1.5 transition-colors ${
                isAdmin
                  ? "border-b-2 border-[#C98620] font-semibold text-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {t.admin}
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleDark}
            aria-label={pickLang(lang, {
              az: "Gündüz/Qaranlıq rejimini dəyiş",
              en: "Toggle light/dark mode",
              ru: "Переключить светлую/тёмную тему",
            })}
            title={
              dark
                ? pickLang(lang, { az: "İşıqlı rejim", en: "Light mode", ru: "Светлая тема" })
                : pickLang(lang, { az: "Qaranlıq rejim", en: "Dark mode", ru: "Тёмная тема" })
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-amber-300 dark:hover:bg-slate-900"
          >
            {dark ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            )}
          </button>

          {/* 3-Language Switcher (AZ / EN / RU) */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen((v) => !v)}
              aria-expanded={langMenuOpen}
              aria-controls="language-options"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              <span>{lang.toUpperCase()}</span>
              <span className="text-[10px] opacity-60">▾</span>
            </button>

            {langMenuOpen && (
              <div
                id="language-options"
                role="group"
                aria-label={pickLang(lang, { az: "Dil seçimi", en: "Choose language", ru: "Выбор языка" })}
                className="absolute right-0 mt-1.5 w-36 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {LANG_OPTIONS.map((opt) => {
                  const selected = lang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setLang(opt.code);
                        setLangMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium transition ${
                        selected
                          ? "bg-[#EEF3FC] font-bold text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]"
                          : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="text-[10px] font-bold opacity-70">{opt.short}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <Link
            href="/profile"
            className={`hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
              isProfile || user
                ? "border-[#153375]/30 bg-[#EEF3FC] text-[#153375] dark:border-slate-700 dark:bg-slate-900 dark:text-[#F2B84B]"
                : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span className="max-w-[120px] truncate">{user ? user.name ?? user.phone : t.profile}</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? pickLang(lang, { az: "Menyunu bağla", en: "Close menu", ru: "Закрыть меню" }) : pickLang(lang, { az: "Menyunu aç", en: "Open menu", ru: "Открыть меню" })}
            aria-expanded={mobileOpen}
            aria-controls="mobile-primary-navigation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {mobileOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M3 12h18M3 6h18M3 18h18" />}
            </svg>
          </button>
        </div>
      </div>

      <nav id="mobile-primary-navigation" hidden={!mobileOpen} aria-label={pickLang(lang, { az: "Əsas menyu", en: "Primary navigation", ru: "Основная навигация" })} className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-col gap-2 text-sm font-medium">
            <Link href="/" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
              {t.home}
            </Link>
            <Link href="/venues" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
              {t.venues}
            </Link>
            <Link href="/restaurants" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
              {t.restaurants}
            </Link>
            <Link href="/live-map" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
              {t.liveMap}
            </Link>
            <Link href="/compare" onClick={() => setMobileOpen(false)} className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
              <span>{t.compare}</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold dark:bg-slate-800">{compareIds.length}</span>
            </Link>
            <Link href="/assistant" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
              {t.assistant}
            </Link>
            {user && (
              <>
              <Link href="/waitlist" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
                {pickLang(lang, { az: "Gözləmə", en: "Waitlist", ru: "Лист ожидания" })}
              </Link>
              <Link href="/table-reservations" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
                {pickLang(lang, { az: "Masa bronlarım", en: "Table bookings", ru: "Брони столов" })}
              </Link>
              <Link href="/reservations" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
                {t.reservations}
              </Link>
              </>
            )}
            {user?.role === "PARTNER" && (
              <Link href="/partner" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
                {t.partner}
              </Link>
            )}
            {user?.role === "ADMIN" && (
              <Link href="/admin" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-900">
                {t.admin}
              </Link>
            )}
            <Link
              href="/profile"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 font-semibold text-[#153375] hover:bg-slate-100 dark:text-[#F2B84B] dark:hover:bg-slate-900"
            >
              {user ? user.name ?? user.phone : t.profile}
            </Link>
          </div>
      </nav>
    </header>
  );
}
