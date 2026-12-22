"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useApp } from "@/components/AppProvider";
import { formatWholeAzn } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { VENUE_META, venues } from "@/lib/mockData";
import { RATINGS_ARE_DEMO } from "@/lib/demo";

export default function ComparePage() {
  const { lang, compareIds, removeCompare, guestEstimateCount, setGuestEstimateCount } = useApp();
  const [guestEstimateDraft, setGuestEstimateDraft] = useState(String(guestEstimateCount));

  const submitGuestEstimate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextCount = Number(guestEstimateDraft);
    if (!Number.isInteger(nextCount) || nextCount < 10 || nextCount > 1000 || nextCount % 10 !== 0) return;
    setGuestEstimateCount(nextCount);
  };

  const comparedVenues = useMemo(
    () => compareIds.map((id) => venues.find((v) => v.id === id)).filter((v): v is NonNullable<typeof v> => Boolean(v)),
    [compareIds],
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">
          {pickLang(lang, { az: "Müqayisə", en: "Compare", ru: "Сравнение" })}
        </span>
      </nav>

      {/* Header */}
      <header className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, {
              az: "YAN-YANA. TAM AYDIN.",
              en: "SIDE BY SIDE. CLEAR AS DAY.",
              ru: "РЯДОМ. ПРОЗРАЧНО И ПОНЯТНО.",
            })}
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {pickLang(lang, {
              az: "Üç gözəl məkan. Bir ideal seçim.",
              en: "Three beautiful places. One perfect choice.",
              ru: "Три прекрасные площадки. Один идеальный выбор.",
            })}
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            {pickLang(lang, {
              az: "Əminliklə seçmək üçün qısa siyahınıza yaxından baxın.",
              en: "A closer look at your shortlist, so you can choose with confidence.",
              ru: "Сравните параметры избранных залов, чтобы принять уверенное решение.",
            })}
          </p>
        </div>

        {/* Adjustable guest estimate input: keep the draft as text so it can be cleared while editing. */}
        <form
          onSubmit={submitGuestEstimate}
          className="inline-flex items-center gap-2.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          <label htmlFor="compare-guest-count">{pickLang(lang, { az: "Qonaq sayı:", en: "Guests:", ru: "Гости:" })}</label>
          <input
            id="compare-guest-count"
            name="guestCount"
            type="number"
            inputMode="numeric"
            min={10}
            max={1000}
            step={10}
            required
            value={guestEstimateDraft}
            onChange={(event) => {
              const rawValue = event.target.value;
              setGuestEstimateDraft(rawValue);
              const nextCount = Number(rawValue);
              if (rawValue !== "" && Number.isInteger(nextCount) && nextCount >= 10 && nextCount <= 1000 && nextCount % 10 === 0) {
                setGuestEstimateCount(nextCount);
              }
            }}
            aria-describedby="compare-guest-count-hint"
            className="w-20 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-center font-bold text-slate-900 outline-none focus:border-[#153375] focus:ring-2 focus:ring-[#153375]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <button
            type="submit"
            className="rounded-md bg-[#153375] px-2.5 py-1.5 font-semibold text-white transition hover:bg-[#0E265A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153375]"
          >
            {pickLang(lang, { az: "Tətbiq et", en: "Apply", ru: "Применить" })}
          </button>
          <span id="compare-guest-count-hint" className="sr-only">
            {pickLang(lang, { az: "10-dan 1000-dək, 10 nəfərlik addımlarla. Enter düyməsi ilə tətbiq edin.", en: "Enter 10 to 1000 in steps of 10. Press Enter to apply.", ru: "Введите от 10 до 1000 с шагом 10. Нажмите Enter для применения." })}
          </span>
        </form>
      </header>

      {/* Empty State or 3-Column Grid */}
      {comparedVenues.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-700">
          <p className="text-base font-bold text-slate-800 dark:text-white">
            {pickLang(lang, {
              az: "Müqayisə siyahınız boşdur",
              en: "Your compare shortlist is empty",
              ru: "Список сравнения пуст",
            })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {pickLang(lang, {
              az: "Kataloqdan 3-dək məkan əlavə edərək yan-yana müqayisə edin.",
              en: "Add up to 3 venues from the catalog to compare pricing and amenities side by side.",
              ru: "Добавьте до 3 площадок из каталога для сравнения цен и условий.",
            })}
          </p>
          <Link
            href="/venues"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, {
              az: "Məkanları kəşf et →",
              en: "Explore venues →",
              ru: "Смотреть площадки →",
            })}
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {comparedVenues.map((venue, index) => {
            const meta = VENUE_META[venue.id];
            const isMiddlePrimary = comparedVenues.length >= 2 && index === 1;
            const totalEstimateQepik = venue.minPerPerson * guestEstimateCount;

            return (
              <article
                key={venue.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="relative">
                  <Image
                    src={venue.coverUrl}
                    alt={venue.name}
                    width={800}
                    height={520}
                    unoptimized
                    className="aspect-[16/10] w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeCompare(venue.id)}
                    aria-label={`Remove ${venue.name} from compare`}
                    className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-xs font-bold text-slate-600 shadow-xs hover:bg-white hover:text-rose-600 dark:bg-slate-900/90 dark:text-slate-200"
                  >
                    ✕
                  </button>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      {venue.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {venue.district}, {pickLang(lang, { az: "Bakı", en: "Baku", ru: "Баку" })}
                    </p>
                  </div>

                  <dl className="mt-5 flex-1 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Adambaşı qiymət", en: "Price per person", ru: "Цена за гостя" })}
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {formatWholeAzn(venue.minPerPerson)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Qonaq tutumu", en: "Guest capacity", ru: "Вместимость" })}
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {venue.maxCapacity}{" "}
                        {pickLang(lang, { az: "qonaq", en: "guests", ru: "гостей" })}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Qonaq reytinqi", en: "Guest rating", ru: "Рейтинг" })}
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        <span className="text-[#F59E0B]">★</span> {venue.rating.toFixed(1)} ({venue.reviewCount}) {RATINGS_ARE_DEMO && <span className="text-[10px] font-medium uppercase text-slate-400">demo</span>}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Keyterinq", en: "Catering", ru: "Кейтеринг" })}
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {meta?.catering ?? "In-house menu"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Parkinq & Wi-Fi", en: "Parking & Wi-Fi", ru: "Паркинг и Wi-Fi" })}
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {meta?.parkingWifi ?? "Included"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Açıq mərasim", en: "Outdoor ceremony", ru: "Выездная церемония" })}
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {meta?.outdoorCeremony ?? "On request"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {pickLang(lang, { az: "Təxmini büdcə", en: "Your venue estimate", ru: "Оценка бюджета" })}
                      </dt>
                      <dd className="font-extrabold text-[#153375] dark:text-[#F2B84B]">
                        {formatWholeAzn(totalEstimateQepik)}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-5">
                    <Link
                      href={`/venues/${venue.id}`}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold transition ${
                        isMiddlePrimary
                          ? "bg-[#153375] text-white hover:bg-[#0E265A]"
                          : "border border-[#153375]/40 text-[#153375] hover:bg-[#153375] hover:text-white dark:border-slate-700 dark:text-white"
                      }`}
                    >
                      <span>
                        {pickLang(lang, {
                          az: "Bu məkana bax",
                          en: "Explore this venue",
                          ru: "Открыть площадку",
                        })}
                      </span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
