"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { HoldCountdown } from "@/components/HoldCountdown";
import type { components } from "@/lib/api/schema";
import { formatMoney } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { getRemainingSeconds } from "@/lib/reservation";

type Reservation = components["schemas"]["Reservation"];
type FilterTab = "active" | "upcoming" | "pending" | "history";

const STATUS_STYLES: Record<Reservation["status"], string> = {
  HELD: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  CONFIRMED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  COMPLETED: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
  EXPIRED: "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
};

function parseInitialTab(searchParams: URLSearchParams): FilterTab {
  const tab = searchParams.get("tab");
  if (tab === "upcoming" || tab === "pending" || tab === "history" || tab === "active") {
    return tab;
  }
  if (searchParams.get("scope") === "past") return "history";
  return "active";
}

function ReservationsCabinetInner() {
  const { lang, user, firebaseUser, authChecked, openOtpModal, notify } = useApp();
  const searchParams = useSearchParams();
  const [selectedTab, setSelectedTab] = useState<FilterTab | null>(null);
  const [items, setItems] = useState<Reservation[]>([]);
  const [loadedKey, setLoadedKey] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const activeTab: FilterTab = selectedTab ?? parseInitialTab(searchParams);
  const scope: "active" | "past" = activeTab === "history" ? "past" : "active";
  const currentKey = user ? `${user.id}:${scope}:${refreshTick}` : "";
  const loading = Boolean(authChecked && user && loadedKey !== currentKey);

  const loadList = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!authChecked || !user) return;
    let cancelled = false;
    const key = `${user.id}:${scope}:${refreshTick}`;
    const load = async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
      const res = await fetch(`/api/v1/reservations?scope=${scope}`, { cache: "no-store", headers });
      const data = res.ok ? (await res.json()) as { items: Reservation[] } : { items: [] };
      if (!cancelled) {
        setItems(data.items ?? []);
        setLoadedKey(key);
      }
    };
    void load().catch(() => {
      if (!cancelled) {
        setItems([]);
        setLoadedKey(key);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authChecked, user, firebaseUser, scope, refreshTick]);

  const visibleItems = useMemo(() => {
    if (activeTab === "upcoming") {
      return items.filter((r) => r.status === "CONFIRMED");
    }
    if (activeTab === "pending") {
      return items.filter((r) => r.status === "HELD");
    }
    return items;
  }, [activeTab, items]);

  const handlePayDeposit = async (reservationId: string) => {
    setBusyId(reservationId);
    try {
      const res = await fetch(`/api/v1/reservations/${encodeURIComponent(reservationId)}/deposit`, {
        method: "POST",
        headers: firebaseUser ? { Authorization: "Bearer " + (await firebaseUser.getIdToken()) } : {},
      });
      const data = (await res.json().catch(() => ({}))) as { paymentUrl?: string; message?: string };
      if (!res.ok || !data.paymentUrl) {
        notify(
          data.message ??
            pickLang(lang, {
              az: "Ödəniş başlatmaq mümkün olmadı.",
              en: "Unable to initiate payment.",
              ru: "Не удалось начать оплату.",
            }),
        );
        loadList();
        return;
      }
      window.location.href = data.paymentUrl;
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (reservationId: string) => {
    setBusyId(reservationId);
    try {
      const res = await fetch(`/api/v1/reservations/${encodeURIComponent(reservationId)}/cancel`, {
        method: "POST",
        headers: firebaseUser ? { Authorization: "Bearer " + (await firebaseUser.getIdToken()) } : {},
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        notify(
          err.message ??
            pickLang(lang, {
              az: "Ləğv etmək mümkün olmadı.",
              en: "Failed to cancel.",
              ru: "Не удалось отменить.",
            }),
        );
        return;
      }
      notify(
        pickLang(lang, {
          az: "Rezervasiya ləğv edildi",
          en: "Reservation cancelled",
          ru: "Бронирование отменено",
        }),
      );
      loadList();
    } finally {
      setBusyId(null);
    }
  };

  const tabs: { id: FilterTab; label: string }[] = [
    { id: "active", label: pickLang(lang, { az: "Aktiv bronlar", en: "All Active", ru: "Активные" }) },
    { id: "upcoming", label: pickLang(lang, { az: "Təsdiqlənmiş", en: "Upcoming", ru: "Предстоящие" }) },
    { id: "pending", label: pickLang(lang, { az: "Gözləyənlər", en: "Pending Holds", ru: "Ожидающие" }) },
    { id: "history", label: pickLang(lang, { az: "Tarixçə", en: "History", ru: "История" }) },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">
          {pickLang(lang, { az: "Bronlarım", en: "My Bookings", ru: "Мои брони" })}
        </span>
      </nav>

      <header className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, { az: "ŞƏXSİ KABİNET", en: "CUSTOMER CABINET", ru: "ЛИЧНЫЙ КАБИНЕТ" })}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Rezervasiyalarım", en: "My Reservations", ru: "Мои бронирования" })}
          </h1>
        </div>

        {user && (
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTab(t.id)}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  activeTab === t.id
                    ? "bg-[#153375] text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {!authChecked ? (
        <p className="mt-8 text-sm text-slate-500">
          {pickLang(lang, { az: "Yüklənir...", en: "Loading...", ru: "Загрузка..." })}
        </p>
      ) : !user ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {pickLang(lang, {
              az: "Kabinetə giriş tələb olunur",
              en: "Sign in to view your bookings",
              ru: "Войдите, чтобы увидеть ваши брони",
            })}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {pickLang(lang, {
              az: "Aktiv və keçmiş rezervasiyalarınızı görmək üçün SMS OTP ilə daxil olun.",
              en: "Verify your phone via SMS OTP to manage holds, deposits, and receipts.",
              ru: "Подтвердите номер по SMS OTP для управления бронями и чеками.",
            })}
          </p>
          <button
            type="button"
            onClick={() => openOtpModal()}
            className="mt-5 rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, { az: "SMS OTP ilə daxil ol", en: "Sign in with SMS OTP", ru: "Войти по SMS OTP" })}
          </button>
        </div>
      ) : loading ? (
        <p className="mt-8 text-sm text-slate-500">
          {pickLang(lang, { az: "Yüklənir...", en: "Loading...", ru: "Загрузка..." })}
        </p>
      ) : visibleItems.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {activeTab === "history"
              ? pickLang(lang, {
                  az: "Keçmiş rezervasiya tapılmadı.",
                  en: "No past reservations found.",
                  ru: "Прошлые бронирования не найдены.",
                })
              : activeTab === "pending"
                ? pickLang(lang, {
                    az: "Hazırda gözləyən hold sorğusu yoxdur.",
                    en: "No pending hold requests right now.",
                    ru: "Нет ожидающих заявок.",
                  })
                : activeTab === "upcoming"
                  ? pickLang(lang, {
                      az: "Yaxınlaşan təsdiqlənmiş tədbir yoxdur.",
                      en: "No upcoming confirmed reservations.",
                      ru: "Нет предстоящих подтверждённых событий.",
                    })
                  : pickLang(lang, {
                      az: "Hazırda aktiv rezervasiyanız yoxdur.",
                      en: "You have no active reservations.",
                      ru: "У вас пока нет активных бронирований.",
                    })}
          </p>
          <Link
            href="/venues"
            className="mt-4 inline-block rounded-xl bg-[#153375] px-4 py-2 text-xs font-semibold text-white"
          >
            {pickLang(lang, { az: "Məkanları kəşf et", en: "Explore venues", ru: "Смотреть площадки" })}
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {visibleItems.map((r) => {
            const expired = r.status === "HELD" && getRemainingSeconds(r.expiresAt) <= 0;
            return (
              <article
                key={r.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_STYLES[r.status]}`}
                    >
                      {r.status}
                    </span>
                    {r.status === "HELD" && r.expiresAt && (
                      <span className="text-xs text-slate-500">
                        {pickLang(lang, { az: "Hold vaxtı:", en: "Hold expires:", ru: "Истекает через:" })}{" "}
                        <HoldCountdown expiresAt={r.expiresAt} onExpire={loadList} />
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    <Link href={`/reservations/${r.id}`} className="hover:underline">
                      {r.venueName}
                    </Link>
                  </h2>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {pickLang(lang, { az: "Tarix:", en: "Date:", ru: "Дата:" })} <strong>{r.date}</strong> · {r.guests}{" "}
                    {pickLang(lang, { az: "qonaq", en: "guests", ru: "гостей" })} ·{" "}
                    {pickLang(lang, { az: "Yekun:", en: "Total:", ru: "Итого:" })}{" "}
                    <strong>{formatMoney(r.quote.total)}</strong> ·{" "}
                    {pickLang(lang, { az: "Beh:", en: "Deposit:", ru: "Депозит:" })}{" "}
                    <strong className="text-[#153375] dark:text-[#F2B84B]">
                      {formatMoney(r.quote.deposit)}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {r.status === "HELD" && (
                    <button
                      type="button"
                      disabled={expired || busyId === r.id}
                      onClick={() => handlePayDeposit(r.id)}
                      className="rounded-xl bg-[#153375] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E265A] disabled:bg-slate-300 disabled:text-slate-500"
                    >
                      {expired
                        ? pickLang(lang, { az: "Vaxtı bitib", en: "Expired", ru: "Истекло" })
                        : pickLang(lang, { az: "Beh ödə", en: "Pay deposit", ru: "Оплатить депозит" })}
                    </button>
                  )}

                  {(r.status === "CONFIRMED" || r.status === "COMPLETED") && (
                    <a
                      href={`/api/v1/reservations/${encodeURIComponent(r.id)}/receipt`}
                      className="rounded-xl border border-[#153375] px-4 py-2 text-xs font-semibold text-[#153375] hover:bg-[#153375] hover:text-white dark:border-[#F2B84B] dark:text-[#F2B84B]"
                    >
                      {pickLang(lang, { az: "PDF Qəbz", en: "PDF Receipt", ru: "PDF Квитанция" })}
                    </a>
                  )}

                  {(r.status === "HELD" || r.status === "CONFIRMED") && (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => handleCancel(r.id)}
                      className="rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30"
                    >
                      {pickLang(lang, { az: "Ləğv et", en: "Cancel", ru: "Отменить" })}
                    </button>
                  )}

                  <Link
                    href={`/reservations/${r.id}`}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    {pickLang(lang, { az: "Detallar", en: "Details", ru: "Детали" })}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ReservationsCabinetPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <ReservationsCabinetInner />
    </Suspense>
  );
}
