"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Menu, Venue } from "@/lib/api/server";
import { auth } from "@/lib/firebase";
import { createFirestoreReview, listFirestoreReviews } from "@/lib/firestoreRepo";
import { pickLang } from "@/lib/i18n";
import { VENUE_META } from "@/lib/mockData";
import type { VenueReview } from "@/lib/mockStore";
import { useApp } from "./AppProvider";
import { MenuCalculator } from "./MenuCalculator";

interface VenueDetailViewProps {
  venue: Venue;
  menu: Menu;
  initialReviews: VenueReview[];
  initialDate?: string;
  initialGuests?: number;
}

export function VenueDetailView({
  venue,
  menu,
  initialReviews,
  initialDate,
  initialGuests,
}: VenueDetailViewProps) {
  const { lang, user, openOtpModal, notify } = useApp();
  const meta = VENUE_META[venue.id];

  const [reviews, setReviews] = useState<VenueReview[]>(initialReviews);
  const [rating, setRating] = useState(5);
  const [eventType, setEventType] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listFirestoreReviews(venue.id)
      .then((fsReviews) => {
        if (cancelled || fsReviews.length === 0) return;
        setReviews((prev) => {
          const seen = new Set(fsReviews.map((r) => r.id));
          return [...fsReviews, ...prev.filter((r) => !seen.has(r.id))];
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [venue.id]);

  const badgeLabel = meta
    ? pickLang(lang, { az: meta.badgeAz, en: meta.badge, ru: meta.badgeRu })
    : undefined;
  const categoryLabel = meta
    ? pickLang(lang, {
        az: meta.categoryLabelAz,
        en: meta.categoryLabelEn,
        ru: meta.categoryLabelRu,
      })
    : venue.category;

  const submitReview = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setReviewError(null);

    if (!user) {
      openOtpModal();
      return;
    }

    if (comment.trim().length < 5) {
      setReviewError(
        pickLang(lang, {
          az: "Rəy ən azı 5 simvol olmalıdır.",
          en: "Review must be at least 5 characters.",
          ru: "Отзыв должен содержать минимум 5 символов.",
        }),
      );
      return;
    }

    setSubmitting(true);
    try {
      const fbUser = auth.currentUser;
      if (fbUser) {
        const created = await createFirestoreReview({
          venueId: venue.id,
          ownerId: fbUser.uid,
          authorName: user.name || fbUser.displayName || "Qonaq",
          rating,
          eventType: eventType.trim() || pickLang(lang, { az: "Tədbir", en: "Event", ru: "Событие" }),
          comment: comment.trim(),
        });
        setReviews((prev) => [created, ...prev]);
        setComment("");
        setEventType("");
        setRating(5);
        notify(
          pickLang(lang, {
            az: "Rəyiniz əlavə edildi",
            en: "Review published",
            ru: "Ваш отзыв опубликован",
          }),
        );
        return;
      }

      const res = await fetch(`/api/v1/venues/${encodeURIComponent(venue.id)}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, eventType, comment }),
      });
      const data = (await res.json().catch(() => ({}))) as VenueReview & { message?: string };
      if (!res.ok || !data.id) {
        setReviewError(
          data.message ??
            pickLang(lang, {
              az: "Rəy göndərmək mümkün olmadı.",
              en: "Could not submit review.",
              ru: "Не удалось отправить отзыв.",
            }),
        );
        return;
      }
      setReviews((prev) => [data, ...prev]);
      setComment("");
      setEventType("");
      setRating(5);
      notify(
        pickLang(lang, {
          az: "Rəyiniz əlavə edildi",
          en: "Review published",
          ru: "Ваш отзыв опубликован",
        }),
      );
    } catch {
      setReviewError(
        pickLang(lang, {
          az: "Rəy göndərmək mümkün olmadı.",
          en: "Could not submit review.",
          ru: "Не удалось отправить отзыв.",
        }),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const totalReviewCount = venue.reviewCount + Math.max(0, reviews.length - initialReviews.length);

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
          <span>{venue.rating.toFixed(1)}</span>
          <span className="font-normal text-slate-400">
            ({totalReviewCount}{" "}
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
                  az: `${hall.capacity} qonağa qədər`,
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
                    alt={`${hall.name}, photo ${i + 1}`}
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
                {pickLang(lang, { az: "Keyterinq", en: "Catering", ru: "Кейтеринг" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {meta?.catering ?? "In-house menu"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">
                {pickLang(lang, { az: "Parkinq & Wi-Fi", en: "Parking & Wi-Fi", ru: "Паркинг и Wi-Fi" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {meta?.parkingWifi ?? "Included"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">
                {pickLang(lang, { az: "Açıq mərasim", en: "Outdoor ceremony", ru: "Выездная церемония" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {meta?.outdoorCeremony ?? "On request"}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Interactive Menu Constructor + Server Quote Verifier */}
      <MenuCalculator
        venue={venue}
        menu={menu}
        initialDate={initialDate}
        initialGuests={initialGuests}
      />

      {/* Verified Guest Reviews */}
      <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
              {pickLang(lang, { az: "QONAQ RƏYLƏRİ", en: "GUEST REVIEWS", ru: "ОТЗЫВЫ ГОСТЕЙ" })}
            </p>
            <h2 className="mt-0.5 text-xl font-extrabold text-slate-900 dark:text-white">
              {pickLang(lang, {
                az: "Təsdiqlənmiş təəssüratlar",
                en: "Verified event impressions",
                ru: "Проверенные впечатления",
              })}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF8EB] px-3 py-1.5 text-xs font-bold text-[#C98620] dark:bg-amber-950/40 dark:text-[#F2B84B]">
            ★ {venue.rating.toFixed(1)} · {totalReviewCount}
          </span>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.35fr_0.9fr]">
          <div className="space-y-3">
            {reviews.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                {pickLang(lang, {
                  az: "Hələ rəy yazılmayıb. İlk rəyi siz yazın!",
                  en: "No reviews yet. Be the first to share your experience!",
                  ru: "Пока нет отзывов. Поделитесь впечатлениями первым!",
                })}
              </p>
            ) : (
              reviews.map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{rev.authorName}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{rev.eventType}</p>
                    </div>
                    <span className="text-xs font-bold text-[#F59E0B]" aria-label={`${rev.rating} out of 5`}>
                      {"★".repeat(rev.rating)}
                      <span className="text-slate-300 dark:text-slate-600">{"★".repeat(5 - rev.rating)}</span>
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {rev.comment}
                  </p>
                </article>
              ))
            )}
          </div>

          <form
            onSubmit={submitReview}
            className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {pickLang(lang, { az: "Rəy əlavə et", en: "Write a review", ru: "Оставить отзыв" })}
            </h3>

            {reviewError && (
              <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
                {reviewError}
              </p>
            )}

            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {pickLang(lang, { az: "Reytinq:", en: "Rating:", ru: "Оценка:" })}
              </span>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`text-lg transition ${
                    star <= rating ? "text-[#F59E0B]" : "text-slate-300 dark:text-slate-600"
                  }`}
                  aria-label={`${star} stars`}
                >
                  ★
                </button>
              ))}
            </div>

            <input
              type="text"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              placeholder={pickLang(lang, {
                az: "Tədbir növü (məs. Toy · 200 qonaq)",
                en: "Event type (e.g. Wedding · 200 guests)",
                ru: "Тип события (напр. Свадьба · 200 гостей)",
              })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />

            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={pickLang(lang, {
                az: "Xidmət, zal və menyu haqqında fikrinizi yazın...",
                en: "Share your thoughts on service, hall, and banquet menu...",
                ru: "Поделитесь впечатлениями о зале, сервисе и меню...",
              })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#153375] py-2.5 text-xs font-semibold text-white transition hover:bg-[#0E265A] disabled:opacity-60"
            >
              {!user
                ? pickLang(lang, {
                    az: "Rəy yazmaq üçün daxil ol",
                    en: "Sign in to post review",
                    ru: "Войти, чтобы оставить отзыв",
                  })
                : submitting
                  ? pickLang(lang, { az: "Göndərilir...", en: "Submitting...", ru: "Отправка..." })
                  : pickLang(lang, { az: "Rəyi paylaş", en: "Submit review", ru: "Опубликовать отзыв" })}
            </button>
          </form>
        </div>
      </section>
    </article>
  );
}
