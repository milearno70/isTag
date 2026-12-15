"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { VenueCard } from "@/lib/api/server";
import { pickLang } from "@/lib/i18n";
import { VENUE_META, VENUE_PHOTOS, type DisplayCategory } from "@/lib/mockData";
import { useApp } from "./AppProvider";
import { SearchBar } from "./SearchBar";
import { VenueCardView } from "./VenueCardView";

type CategoryFilter = "ALL" | DisplayCategory;

const CATEGORY_TABS: {
  key: CategoryFilter;
  labelEn: string;
  labelAz: string;
  labelRu: string;
  icon: React.ReactNode;
}[] = [
  {
    key: "ALL",
    labelEn: "All venues",
    labelAz: "Bütün məkanlar",
    labelRu: "Все площадки",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
  },
  {
    key: "WEDDING",
    labelEn: "Wedding venues",
    labelAz: "Şadlıq sarayları",
    labelRu: "Банкетные залы",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
    ),
  },
  {
    key: "GARDEN",
    labelEn: "Gardens & outdoor",
    labelAz: "Bağ və açıq məkan",
    labelRu: "Сад и открытый воздух",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 3v18M5 10c2-3 5-4 7-4s5 1 7 4c-2 3-5 4-7 4s-5-1-7-4z" />
      </svg>
    ),
  },
  {
    key: "HOTEL",
    labelEn: "Hotels & ballrooms",
    labelAz: "Otel və banket zalları",
    labelRu: "Отели и залы",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4" />
      </svg>
    ),
  },
  {
    key: "RESTAURANT",
    labelEn: "Restaurants",
    labelAz: "Restoranlar",
    labelRu: "Рестораны",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
      </svg>
    ),
  },
  {
    key: "LOUNGE",
    labelEn: "Lounges",
    labelAz: "Lounge məkanlar",
    labelRu: "Лаунж-бары",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M8 22h8M12 11v11M4 3h16l-8 8-8-8z" />
      </svg>
    ),
  },
  {
    key: "SEASIDE",
    labelEn: "Seaside venue",
    labelAz: "Dənizkənarı",
    labelRu: "У моря",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
      </svg>
    ),
  },
];

export function HomeShowcase({ venues }: { venues: VenueCard[] }) {
  const { lang } = useApp();
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("ALL");
  const tabsRef = useRef<HTMLDivElement>(null);

  const visibleVenues = useMemo(() => {
    if (activeCategory === "ALL") return venues;
    return venues.filter((v) => VENUE_META[v.id]?.displayCategory === activeCategory);
  }, [venues, activeCategory]);

  const scrollTabs = (dir: number) => {
    tabsRef.current?.scrollBy({ left: dir * 240, behavior: "smooth" });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      {/* Hero Banner */}
      <section className="relative">
        <div className="relative overflow-hidden rounded-[24px] bg-[#140d07] min-h-[390px] sm:min-h-[430px] flex items-center">
          <Image
            src={VENUE_PHOTOS.buta}
            alt="Luxury Azerbaijan banquet hall"
            fill
            unoptimized
            priority
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0d0804]/90 via-[#0d0804]/65 to-[#0d0804]/25" />

          <div className="relative z-10 max-w-2xl px-6 py-12 sm:px-12 sm:py-16">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F2B84B]/40 bg-black/45 px-3.5 py-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F2B84B] backdrop-blur-xs">
              <span>✦</span>
              <span>
                {pickLang(lang, {
                  az: "NÖVBƏTİ FƏSLİNİZ BURADAN BAŞLAYIR",
                  en: "YOUR NEXT CHAPTER STARTS HERE",
                  ru: "ВАША НОВАЯ ГЛАВА НАЧИНАЕТСЯ ЗДЕСЬ",
                })}
              </span>
            </span>

            <h1 className="mt-5 text-3xl font-extrabold leading-[1.12] tracking-tight text-white sm:text-5xl">
              {lang === "az" ? (
                <>
                  Xüsusi bir gün.
                  <br />
                  Qeyri-adi{" "}
                  <span className="font-serif-accent italic font-normal text-[#F2B84B]">məkan.</span>
                </>
              ) : lang === "ru" ? (
                <>
                  Особый повод.
                  <br />
                  Исключительное{" "}
                  <span className="font-serif-accent italic font-normal text-[#F2B84B]">место.</span>
                </>
              ) : (
                <>
                  A special occasion.
                  <br />
                  An extraordinary{" "}
                  <span className="font-serif-accent italic font-normal text-[#F2B84B]">place.</span>
                </>
              )}
            </h1>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-200/90 sm:text-[15px]">
              {pickLang(lang, {
                az: "Səmimi məclislərdən möhtəşəm başlanğıclara qədər. Azərbaycanın ən gözəl məkanlarını kəşf edin və bron edin.",
                en: "From intimate celebrations to grand beginnings. Discover and book Azerbaijan's most beautiful venues.",
                ru: "От камерных ужинов до пышных торжеств. Выбирайте и бронируйте лучшие площадки Азербайджана.",
              })}
            </p>

            {/* Social Proof */}
            <div className="mt-6 flex items-center gap-3 pb-6 sm:pb-8">
              <div className="flex -space-x-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1b120b] bg-[#D97706] text-xs font-bold text-white">
                  A
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1b120b] bg-[#153375] text-xs font-bold text-white">
                  R
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1b120b] bg-[#0F766E] text-xs font-bold text-white">
                  N
                </span>
              </div>
              <div>
                <div className="text-xs tracking-wider text-[#F2B84B]">★★★★★</div>
                <p className="text-[11px] font-medium text-slate-200/90">
                  {pickLang(lang, {
                    az: "2,000+ məmnun ev sahibinin seçimi",
                    en: "Trusted by 2,000+ happy hosts",
                    ru: "Нам доверяют 2,000+ организаторов",
                  })}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Floating Overlapping Search Bar */}
        <div className="relative z-20 mx-auto -mt-10 max-w-4xl px-2 sm:px-4">
          <SearchBar />
        </div>
      </section>

      {/* Trust Strip */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[#153375] dark:text-[#F2B84B]">✓</span>
          {pickLang(lang, {
            az: "Təsdiqlənmiş məkanlar",
            en: "Verified venues",
            ru: "Проверенные площадки",
          })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[#153375] dark:text-[#F2B84B]">✓</span>
          {pickLang(lang, {
            az: "Şəffaf qiymətlər",
            en: "Transparent pricing",
            ru: "Прозрачные цены",
          })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[#153375] dark:text-[#F2B84B]">◷</span>
          {pickLang(lang, {
            az: "Real vaxtda mövcudluq",
            en: "Real-time availability",
            ru: "Актуальное расписание",
          })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[#153375] dark:text-[#F2B84B]">♡</span>
          {pickLang(lang, {
            az: "Özəl anlarınız üçün",
            en: "Made for your moments",
            ru: "Создано для ваших событий",
          })}
        </span>
      </div>

      {/* Category Filter Strip */}
      <section className="mt-12 space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
              {pickLang(lang, {
                az: "ÖZÜNÜZƏ UYĞUN MƏKANI TAPIN",
                en: "FIND YOUR KIND OF SPECIAL",
                ru: "НАЙДИТЕ СВОЙ ФОРМАТ",
              })}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {pickLang(lang, {
                az: "Hər tədbir üçün bir məkan",
                en: "A place for every occasion",
                ru: "Площадка для любого события",
              })}
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            {pickLang(lang, {
              az: "Sizin xəyalınız. İdeal mühit.",
              en: "Your vision. The perfect setting.",
              ru: "Ваша идея. Идеальная атмосфера.",
            })}
          </p>
        </div>

        <div className="space-y-1.5">
          <div ref={tabsRef} className="thin-track flex items-center gap-2.5 overflow-x-auto pb-2.5">
            {CATEGORY_TABS.map((tab) => {
              const active = activeCategory === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveCategory(tab.key)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-[#153375] bg-[#153375] text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className={active ? "text-white" : "text-slate-500 dark:text-slate-400"}>{tab.icon}</span>
                  <span>{pickLang(lang, { az: tab.labelAz, en: tab.labelEn, ru: tab.labelRu })}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <button
              type="button"
              onClick={() => scrollTabs(-1)}
              aria-label="Scroll categories left"
              className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              ◀
            </button>
            <button
              type="button"
              onClick={() => scrollTabs(1)}
              aria-label="Scroll categories right"
              className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              ▶
            </button>
          </div>
        </div>
      </section>

      {/* Featured Venues Grid */}
      <section className="mt-10 space-y-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {pickLang(lang, {
                az: "Ev sahiblərinin sevimlisi.",
                en: "Loved by hosts. Chosen for a reason.",
                ru: "Выбор организаторов. Проверено временем.",
              })}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {pickLang(lang, {
                az: "Unudulmaz tədbirlər üçün ən çox seçilən məkanları kəşf edin.",
                en: "Explore the most sought-after spaces for unforgettable events.",
                ru: "Откройте самые востребованные площадки для незабываемых торжеств.",
              })}
            </p>
          </div>
          <Link
            href="/venues"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#153375] hover:underline dark:text-[#F2B84B]"
          >
            <span>
              {pickLang(lang, {
                az: "Bütün məkanlara bax",
                en: "View all venues",
                ru: "Все площадки",
              })}
            </span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {visibleVenues.map((venue) => (
            <VenueCardView key={venue.id} venue={venue} />
          ))}
        </div>
      </section>

      {/* Split Editorial CTA Card */}
      <section className="mt-16 overflow-hidden rounded-3xl bg-[#F5F1E8] dark:bg-slate-900">
        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="flex flex-col justify-center p-8 sm:p-12 lg:p-14">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
              {pickLang(lang, {
                az: "AZ PLANLAMA. ÇOX BAYRAM.",
                en: "LESS PLANNING. MORE CELEBRATING.",
                ru: "МЕНЬШЕ ХЛОПОТ. БОЛЬШЕ ПРАЗДНИКА.",
              })}
            </p>
            <h2 className="mt-2.5 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {pickLang(lang, {
                az: "Böyük anlar doğru məkanla başlayır.",
                en: "Great moments start with the right space.",
                ru: "Яркие моменты начинаются с правильной площадки.",
              })}
            </h2>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
              {pickLang(lang, {
                az: "Seçdiklərinizi müqayisə edin, ideal menyunuzu qurun və rəsmi rezervasiyanı bir yerdə tamamlayın.",
                en: "Compare your favorites, build your perfect menu, and make it official. All in one beautiful place.",
                ru: "Сравнивайте избранные залы, собирайте идеальное меню и оформляйте бронь в одном месте.",
              })}
            </p>
            <div className="mt-6">
              <Link
                href="/compare"
                className="inline-flex items-center gap-2 rounded-xl bg-[#153375] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#0E265A]"
              >
                <span>
                  {pickLang(lang, {
                    az: "İdeal uyğunluğu tap",
                    en: "Find your perfect match",
                    ru: "Найти идеальный вариант",
                  })}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>

          <div className="relative min-h-[260px] md:min-h-[340px]">
            <Image
              src={VENUE_PHOTOS.shirvanshah}
              alt="Outdoor banquet garden venue"
              fill
              unoptimized
              className="object-cover"
            />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mt-16 border-y border-[#DED9CF] py-14 dark:border-slate-800">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#B99A62]">
              {pickLang(lang, { az: "SADƏ VƏ DÜŞÜNÜLMÜŞ", en: "A CONSIDERED WAY TO BOOK", ru: "ПРОСТОЙ ПУТЬ К БРОНИ" })}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight text-[#202321] dark:text-white">
              {pickLang(lang, { az: "Axtarışdan xatirəyə.", en: "From search to the moment.", ru: "От поиска к вашему событию." })}
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[#5D625D] dark:text-slate-300">
              {pickLang(lang, {
                az: "IS-TAG məkan, menyu və rezervasiya qərarlarını bir sakit axında birləşdirir.",
                en: "IS-TAG brings the venue, the menu, and the reservation decision into one calm flow.",
                ru: "IS-TAG объединяет площадку, меню и бронирование в одном понятном сценарии.",
              })}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                number: "01",
                title: { az: "Kəşf edin", en: "Discover", ru: "Откройте" },
                body: { az: "Tarixinizə, qonaq sayınıza və üslubunuza uyğun məkanları tapın.", en: "Find spaces that fit your date, guest count, and sense of occasion.", ru: "Найдите место под дату, число гостей и настроение события." },
              },
              {
                number: "02",
                title: { az: "Müqayisə edin", en: "Compare", ru: "Сравните" },
                body: { az: "Üç məkana qədər detalları və menyuları yan-yana görün.", en: "See up to three venues and their details side by side.", ru: "Сравните до трёх площадок и их детали рядом." },
              },
              {
                number: "03",
                title: { az: "Bron edin", en: "Reserve", ru: "Забронируйте" },
                body: { az: "Seçiminizi təsdiqləyin və xüsusi gününüzü planlamağa başlayın.", en: "Confirm your choice and start planning the part that matters.", ru: "Подтвердите выбор и начните планировать главное." },
              },
            ].map((step) => (
              <div key={step.number} className="rounded-2xl border border-[#DED9CF] bg-white/70 p-5 dark:border-slate-800 dark:bg-slate-900/70">
                <span className="font-serif-accent text-2xl italic text-[#B99A62]">{step.number}</span>
                <h3 className="mt-6 text-sm font-bold text-[#202321] dark:text-white">{pickLang(lang, step.title)}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#5D625D] dark:text-slate-400">{pickLang(lang, step.body)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Partner CTA */}
      <section className="mt-16 overflow-hidden rounded-3xl bg-[#202321] text-[#F8F6F1]">
        <div className="grid gap-8 px-7 py-9 sm:px-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center lg:px-14 lg:py-12">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#D7BB83]">
              {pickLang(lang, { az: "MƏKAN SAHİBLƏRİ ÜÇÜN", en: "FOR VENUE PARTNERS", ru: "ДЛЯ ПАРТНЁРОВ" })}
            </p>
            <h2 className="mt-2 max-w-xl text-2xl font-extrabold leading-tight sm:text-3xl">
              {pickLang(lang, { az: "Məkanınızı doğru qonaqlarla tanış edin.", en: "Put your space in front of the right guests.", ru: "Покажите вашу площадку правильным гостям." })}
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#C7CBC4]">
              {pickLang(lang, {
                az: "Məkan profili, menyu, təqvim və sorğuları bir paneldə idarə edin.",
                en: "Manage your profile, menu, calendar, and incoming requests from one focused partner workspace.",
                ru: "Управляйте профилем, меню, календарём и заявками в одной панели партнёра.",
              })}
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <Link href="/partner" className="inline-flex items-center gap-2 rounded-xl bg-[#D7BB83] px-5 py-3 text-xs font-bold text-[#202321] transition hover:bg-[#E5CE9D]">
              {pickLang(lang, { az: "Partnyor panelinə keçin", en: "Explore the partner panel", ru: "Открыть панель партнёра" })}
              <span aria-hidden="true">→</span>
            </Link>
            <span className="text-xs text-[#AEB5AA]">{pickLang(lang, { az: "Müraciət 2 dəqiqədən az çəkir.", en: "Applications take less than two minutes.", ru: "Заявка занимает менее двух минут." })}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
