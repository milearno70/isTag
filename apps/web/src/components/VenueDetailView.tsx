"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { components } from "@/lib/api/schema";
import { pickLang } from "@/lib/i18n";
import type { VenueRichMeta } from "@/lib/mockData";
import type { VenueReview } from "@/lib/mockStore";
import { useApp } from "./AppProvider";
import { MenuCalculator } from "./MenuCalculator";
import { RATINGS_ARE_DEMO } from "@/lib/demo";

type Venue = components["schemas"]["Venue"];
type Menu = components["schemas"]["Menu"];

interface VenueDetailViewProps {
  venue: Venue;
  menu: Menu;
  meta?: VenueRichMeta;
}

export function VenueDetailView({ venue, menu, meta }: VenueDetailViewProps) {
  const { lang, user, firebaseUser, openOtpModal, notify } = useApp();
  const [reviews, setReviews] = useState<VenueReview[]>([]);
  const [rating, setRating] = useState(5);
  const [eventType, setEventType] = useState("");
  const [comment, setComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadReviews = async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) {
        try {
          headers.Authorization = "Bearer " + (await firebaseUser.getIdToken());
        } catch {
          // The public review list remains readable without a Firebase token.
        }
      }
      const res = await fetch(`/api/v1/venues/${encodeURIComponent(venue.id)}/reviews`, { cache: "no-store", headers }).catch(() => null);
      const data = res?.ok ? (await res.json().catch(() => null)) as { items?: VenueReview[] } | null : null;
      if (cancelled) return;
      setReviews(data?.items ?? []);
    };
    void loadReviews();
    return () => { cancelled = true; };
  }, [venue.id, firebaseUser]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    if (!user) {
      openOtpModal();
      return;
    }
    const cleanComment = comment.trim();
    if (cleanComment.length < 5) {
      setReviewError(
        pickLang(lang, {
          az: "Rəy mətni ən azı 5 simvol olmalıdır.",
          en: "Review comment must be at least 5 characters.",
          ru: "Текст отзыва должен содержать минимум 5 символов.",
        }),
      );
      return;
    }

    setReviewBusy(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken());
      const res = await fetch(`/api/v1/venues/${encodeURIComponent(venue.id)}/reviews`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          rating,
          eventType: eventType.trim() || undefined,
          comment: cleanComment,
        }),
      });
      const data = (await res.json().catch(() => null)) as (VenueReview & { message?: string }) | null;
      if (!res.ok || !data) {
        setReviewError(
          data?.message ??
            pickLang(lang, {
              az: "Rəy əlavə olunmadı.",
              en: "Failed to submit review.",
              ru: "Не удалось отправить отзыв.",
            }),
        );
        return;
      }
      const created: VenueReview = data;

      if (created) {
        setReviews((prev) => [created!, ...prev]);
        setComment("");
        setEventType("");
        setRating(5);
        notify(
          pickLang(lang, {
            az: "Rəyiniz əlavə edildi!",
            en: "Your review has been published!",
            ru: "Ваш отзыв опубликован!",
          }),
        );
      }
    } catch {
      setReviewError(
        pickLang(lang, {
          az: "Rəy əlavə olunarkən xəta baş verdi.",
          en: "Could not publish review.",
          ru: "Ошибка при публикации отзыва.",
        }),
      );
    } finally {
      setReviewBusy(false);
    }
  };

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
          </span> {RATINGS_ARE_DEMO && <span className="text-[10px] font-medium uppercase text-slate-400">demo</span>}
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

      {/* Guest Reviews */}
      <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Qonaq rəyləri", en: "Guest Reviews", ru: "Отзывы гостей" })}
          </h2>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {reviews.length}{" "}
            {pickLang(lang, { az: "yeni rəy", en: "recent reviews", ru: "новых отзывов" })}
          </span>
        </div>

        <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1" role="group" aria-label={pickLang(lang, { az: "Ulduz reytinqi", en: "Star rating", ru: "Оценка в звёздах" })}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`${star} stars`}
                  aria-pressed={rating === star}
                  className={`text-lg transition ${
                    star <= rating ? "text-[#F59E0B]" : "text-slate-300 dark:text-slate-600"
                  }`}
                >
                  ★
                </button>
              ))}
            </div>
            <label htmlFor="review-event-type" className="sr-only">{pickLang(lang, { az: "Tədbir növü", en: "Event type", ru: "Тип события" })}</label>
            <input
              id="review-event-type"
              type="text"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              maxLength={80}
              placeholder={pickLang(lang, {
                az: "Tədbir növü (məs. Toy · 200 qonaq)",
                en: "Event type (e.g. Wedding · 200 guests)",
                ru: "Тип события (напр. Свадьба · 200 гостей)",
              })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs sm:w-64 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <label htmlFor="review-comment" className="sr-only">{pickLang(lang, { az: "Rəy mətni", en: "Review comment", ru: "Текст отзыва" })}</label>
          <textarea
            id="review-comment"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={500}
            placeholder={pickLang(lang, {
              az: "Məkan, xidmət və mətbəx haqqında təəssüratınızı paylaşın...",
              en: "Share your experience about the hall, service, and catering...",
              ru: "Поделитесь впечатлением о зале, сервисе и кухне...",
            })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />

          {reviewError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
              {reviewError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={reviewBusy}
              className="rounded-lg bg-[#153375] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
            >
              {!user
                ? pickLang(lang, {
                    az: "Rəy yazmaq üçün daxil olun",
                    en: "Sign in to review",
                    ru: "Войдите, чтобы оставить отзыв",
                  })
                : reviewBusy
                  ? pickLang(lang, { az: "Göndərilir...", en: "Submitting...", ru: "Отправка..." })
                  : pickLang(lang, { az: "Rəyi paylaş", en: "Post review", ru: "Опубликовать отзыв" })}
            </button>
          </div>
        </form>

        <div className="mt-5 space-y-3">
          {reviews.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pickLang(lang, {
                az: "İlk rəyi siz yazın.",
                en: "Be the first guest to leave a review.",
                ru: "Станьте первым гостем, оставившим отзыв.",
              })}
            </p>
          ) : (
            reviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-xl border border-slate-100 p-4 dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{rev.authorName}</p>
                    <p className="text-[11px] text-slate-400">{rev.eventType}</p>
                    {rev.verified && (
                      <span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        ✓ Təsdiqlənmiş ziyarət
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-[#F59E0B]">
                    {"★".repeat(Math.max(1, Math.min(5, rev.rating)))}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {rev.comment}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </article>
  );
}
