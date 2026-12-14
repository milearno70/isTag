"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { HoldCountdown } from "@/components/HoldCountdown";
import type { components } from "@/lib/api/schema";
import { auth } from "@/lib/firebase";
import {
  getFirestoreReservation,
  updateFirestoreReservationStatus,
} from "@/lib/firestoreRepo";
import { formatMoney } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { downloadClientReceiptPdf } from "@/lib/receiptClient";
import { getRemainingSeconds } from "@/lib/reservation";

type Reservation = components["schemas"]["Reservation"];

export default function ReservationDetailPage() {
  const params = useParams<{ reservationId: string }>();
  const router = useRouter();
  const reservationId = params?.reservationId ?? "";
  const { lang, user, firebaseUser, authChecked, openOtpModal, notify } = useApp();

  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [isFirestoreDoc, setIsFirestoreDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchedOnce, setFetchedOnce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const expiredSyncedRef = useRef<Set<string>>(new Set());

  const fetchReservation = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!authChecked || !user || !reservationId) return;
    let cancelled = false;
    const fbUser = firebaseUser ?? auth.currentUser;

    (async () => {
      if (fbUser) {
        const fsDoc = await getFirestoreReservation(reservationId).catch(() => null);
        if (fsDoc) {
          let normalized = fsDoc;
          if (fsDoc.status === "HELD" && getRemainingSeconds(fsDoc.expiresAt) <= 0) {
            if (!expiredSyncedRef.current.has(fsDoc.id)) {
              expiredSyncedRef.current.add(fsDoc.id);
              void updateFirestoreReservationStatus(fsDoc.id, "EXPIRED", {
                hallId: fsDoc.hallId,
                date: fsDoc.date,
              }).catch(() => {});
            }
            normalized = { ...fsDoc, status: "EXPIRED" as const };
          }
          if (!cancelled) {
            setReservation(normalized);
            setIsFirestoreDoc(true);
            setError(null);
            setFetchedOnce(true);
          }
          return;
        }
      }

      const res = await fetch(`/api/v1/reservations/${encodeURIComponent(reservationId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message ?? `Rezervasiya yüklənmədi (${res.status}).`);
      }
      const data = (await res.json()) as Reservation;
      if (!cancelled) {
        setReservation(data);
        setIsFirestoreDoc(false);
        setError(null);
        setFetchedOnce(true);
      }
    })().catch((err: Error) => {
      if (!cancelled) {
        setError(err.message);
        setReservation(null);
        setFetchedOnce(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, user, reservationId, refreshTick]);

  const loading = Boolean(authChecked && user && !fetchedOnce);

  const handlePayDeposit = async () => {
    if (!reservation) return;
    if (isFirestoreDoc) {
      router.push(`/payment/${encodeURIComponent(reservation.id)}`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/reservations/${encodeURIComponent(reservation.id)}/deposit`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as { paymentUrl?: string; message?: string };
      if (!res.ok || !data.paymentUrl) {
        notify(data.message ?? pickLang(lang, { az: "Ödəniş başlatmaq mümkün olmadı.", en: "Unable to initiate payment.", ru: "Не удалось начать оплату." }));
        await fetchReservation();
        return;
      }
      window.location.href = data.paymentUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!reservation) return;
    setBusy(true);
    try {
      if (isFirestoreDoc) {
        await updateFirestoreReservationStatus(reservation.id, "CANCELLED", {
          hallId: reservation.hallId,
          date: reservation.date,
        });
        notify(pickLang(lang, { az: "Rezervasiya ləğv edildi", en: "Reservation cancelled", ru: "Бронирование отменено" }));
        await fetchReservation();
        return;
      }

      const res = await fetch(`/api/v1/reservations/${encodeURIComponent(reservation.id)}/cancel`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        notify(err.message ?? pickLang(lang, { az: "Ləğv edilə bilmədi.", en: "Unable to cancel.", ru: "Не удалось отменить." }));
        return;
      }
      notify(pickLang(lang, { az: "Rezervasiya ləğv edildi", en: "Reservation cancelled", ru: "Бронирование отменено" }));
      await fetchReservation();
    } catch {
      notify(pickLang(lang, { az: "Ləğv edilə bilmədi.", en: "Unable to cancel.", ru: "Не удалось отменить." }));
    } finally {
      setBusy(false);
    }
  };

  const isHoldExpired =
    reservation?.status === "HELD" && getRemainingSeconds(reservation.expiresAt) <= 0;

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <Link href="/reservations" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Bronlarım", en: "Bookings", ru: "Мои брони" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">
          #{reservationId.slice(0, 8)}
        </span>
      </nav>

      {!authChecked || loading ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          {pickLang(lang, {
            az: "Serverdən bron statusu yoxlanılır...",
            en: "Verifying booking status...",
            ru: "Проверка статуса бронирования...",
          })}
        </div>
      ) : !user ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-800 dark:text-white">
            {pickLang(lang, {
              az: "Bu rezervasiyanı görmək üçün daxil olun.",
              en: "Sign in to view this reservation.",
              ru: "Войдите, чтобы просмотреть это бронирование.",
            })}
          </p>
          <button
            type="button"
            onClick={() => openOtpModal(() => fetchReservation())}
            className="mt-4 rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white"
          >
            {pickLang(lang, { az: "SMS OTP ilə daxil ol", en: "Sign in with SMS OTP", ru: "Войти по SMS OTP" })}
          </button>
        </div>
      ) : error || !reservation ? (
        <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
          {error ?? pickLang(lang, { az: "Rezervasiya tapılmadı.", en: "Reservation not found.", ru: "Бронирование не найдено." })}
        </div>
      ) : (
        <section className="mt-6 space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5 dark:border-slate-800">
            <div>
              <span className="inline-block rounded-full bg-[#EEF3FC] px-3 py-1 text-xs font-bold text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
                {reservation.status}
              </span>
              <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {reservation.venueName}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                {pickLang(lang, { az: "Tədbir tarixi:", en: "Event date:", ru: "Дата события:" })}{" "}
                <strong>{reservation.date}</strong> · {reservation.guests}{" "}
                {pickLang(lang, { az: "qonaq", en: "guests", ru: "гостей" })}
              </p>
            </div>

            {reservation.status === "HELD" && reservation.expiresAt && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-right dark:border-amber-800 dark:bg-amber-950/40">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  {pickLang(lang, { az: "Beh üçün qalan vaxt", en: "Hold expires in", ru: "До окончания холда" })}
                </p>
                <div className="mt-0.5 text-xl">
                  <HoldCountdown expiresAt={reservation.expiresAt} onExpire={fetchReservation} />
                </div>
              </div>
            )}
          </div>

          <dl className="grid gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3 dark:bg-slate-800/70">
            <div>
              <dt className="text-xs text-slate-500">
                {pickLang(lang, { az: "Adambaşı", en: "Per person", ru: "На человека" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {formatMoney(reservation.quote.perPerson)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">
                {pickLang(lang, { az: "Ümumi məbləğ", en: "Total", ru: "Итого" })}
              </dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {formatMoney(reservation.quote.total)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">
                {pickLang(lang, { az: "Beh (20%)", en: "Deposit (20%)", ru: "Депозит (20%)" })}
              </dt>
              <dd className="mt-0.5 font-extrabold text-[#153375] dark:text-[#F2B84B]">
                {formatMoney(reservation.quote.deposit)}
              </dd>
            </div>
          </dl>

          {isHoldExpired && (
            <p className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
              {pickLang(lang, {
                az: "15 dəqiqəlik hold müddəti bitdiyi üçün ödəniş bloklanıb. Zəhmət olmasa yenidən bron edin.",
                en: "15-minute hold expired — deposit payment is blocked. Please create a new reservation.",
                ru: "Срок холда (15 мин) истёк — оплата заблокирована. Оформите новое бронирование.",
              })}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {reservation.status === "HELD" && (
              <button
                type="button"
                disabled={isHoldExpired || busy}
                onClick={handlePayDeposit}
                className="rounded-xl bg-[#153375] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0E265A] disabled:bg-slate-300 disabled:text-slate-500"
              >
                {pickLang(lang, {
                  az: `Beh ödə (${formatMoney(reservation.quote.deposit)})`,
                  en: `Pay deposit (${formatMoney(reservation.quote.deposit)})`,
                  ru: `Оплатить депозит (${formatMoney(reservation.quote.deposit)})`,
                })}
              </button>
            )}

            {(reservation.status === "CONFIRMED" || reservation.status === "COMPLETED") &&
              (isFirestoreDoc ? (
                <button
                  type="button"
                  onClick={() => downloadClientReceiptPdf(reservation, user.phone || user.name || "Host")}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#153375] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0E265A]"
                >
                  <span>
                    {pickLang(lang, {
                      az: "PDF Qəbz yüklə",
                      en: "Download PDF Receipt",
                      ru: "Скачать PDF чек",
                    })}
                  </span>
                </button>
              ) : (
                <a
                  href={`/api/v1/reservations/${encodeURIComponent(reservation.id)}/receipt`}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#153375] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0E265A]"
                >
                  <span>
                    {pickLang(lang, {
                      az: "PDF Qəbz yüklə",
                      en: "Download PDF Receipt",
                      ru: "Скачать PDF чек",
                    })}
                  </span>
                </a>
              ))}

            {(reservation.status === "HELD" || reservation.status === "CONFIRMED") && (
              <button
                type="button"
                disabled={busy}
                onClick={handleCancel}
                className="rounded-xl border border-rose-200 px-5 py-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30"
              >
                {pickLang(lang, {
                  az: "Rezervasiyanı ləğv et",
                  en: "Cancel reservation",
                  ru: "Отменить бронь",
                })}
              </button>
            )}

            <button
              type="button"
              onClick={fetchReservation}
              className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              {pickLang(lang, { az: "Statusu yenilə", en: "Refresh status", ru: "Обновить статус" })}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
