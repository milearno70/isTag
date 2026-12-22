"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";

type Analytics = {
  range: { from: string | null; to: string | null };
  totals: {
    bookings: number;
    tableReservations: number;
    grossRevenue: string;
    reviews: number;
    terminalTableReservations: number;
    cancelledTableReservations: number;
    noShowTableReservations: number;
    cancellationRate: number | null;
    noShowRate: number | null;
    waitlistAccepted: number;
    waitlistOffered: number;
    waitlistWaiting: number;
  };
  venues: Array<{
    venueId: string;
    venueName: string;
    status: string;
    ratingAverage: number;
    reviewCount: number;
    commissionRate: number;
    eventBookings: number;
    tableReservations: number;
    grossPaidAZN: string;
    periodReviewCount: number;
    periodAverageReview: number | null;
    tableReservationStatuses: {
      held: number;
      confirmed: number;
      seated: number;
      completed: number;
      cancelled: number;
      expired: number;
      noShow: number;
    };
    terminalTableReservations: number;
    cancellationRate: number | null;
    noShowRate: number | null;
    identifiedCompletedCustomers: number;
    repeatCustomers: number;
    repeatCustomerRate: number | null;
    peakReservationHour: number | null;
    peakReservationCount: number;
    waitlistStatuses: {
      waiting: number;
      offered: number;
      accepted: number;
      expired: number;
      cancelled: number;
    };
  }>;
};

function formatRate(value: number | null) {
  return value === null ? "—" : (value * 100).toFixed(1) + "%";
}

export function PartnerAnalytics() {
  const { user, firebaseUser } = useApp();
  const [data, setData] = useState<Analytics | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const headers: Record<string, string> = {};
      if (firebaseUser) {
        const token = await firebaseUser.getIdToken().catch(() => "");
        if (token) headers.Authorization = "Bearer " + token;
      }
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const response = await fetch("/api/v1/partner/analytics?" + params.toString(), { cache: "no-store", headers });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.message || "Analitika məlumatlarını yükləmək mümkün olmadı.");
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xəta baş verdi.");
    } finally {
      setBusy(false);
    }
  }, [firebaseUser, from, to]);

  useEffect(() => { if (user?.role === "PARTNER") void Promise.resolve().then(load); }, [user, load]);

  return (
    <main className="mx-auto min-h-[70vh] max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">PARTNER INSIGHTS</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Restoran analitikası</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Rezervasiyalar, rezervasiya nəticələri, müştəri təkrarı, ödənişlər və rəylər.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Başlanğıc tarix<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Bitmə tarix<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Tətbiq et</button>
      </form>
      {error && <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
      {busy && <p className="text-sm text-slate-500">Yüklənir...</p>}
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Tədbir rezervasiyaları", data.totals.bookings],
              ["Masa rezervasiyaları", data.totals.tableReservations],
              ["Brüt ödənilmiş məbləğ", data.totals.grossRevenue + " AZN"],
              ["Yeni rəylər", data.totals.reviews],
              ["İmtina payı", formatRate(data.totals.cancellationRate)],
              ["Gəlməmə payı", formatRate(data.totals.noShowRate)],
              ["Qəbul edilmiş gözləmə təklifləri", data.totals.waitlistAccepted],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            İmtina və gəlməmə paylarının məxrəci təsdiqlənmiş, oturdulmuş, tamamlanmış, ləğv edilmiş və no-show rezervasiyalardır; HELD və EXPIRED saxlamalar daxil deyil.
            Gözləmə siyahısı göstəriciləri cari status saylarıdır, çevrilmə faizi deyil. Brüt ödəniş komissiya çıxılmamış məbləğdir, xalis gəlir deyil.
          </div>
          <div className="mt-7 space-y-4">
            {data.venues.map((venue) => (
              <article key={venue.venueId} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-slate-900 dark:text-white">{venue.venueName}</h2>
                  <span className="text-xs text-slate-500">Komissiya: {venue.commissionRate}%</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div><p className="text-xs text-slate-500">Tədbir bronları</p><p className="mt-1 text-lg font-semibold">{venue.eventBookings}</p></div>
                  <div><p className="text-xs text-slate-500">Masa rezervasiyaları</p><p className="mt-1 text-lg font-semibold">{venue.tableReservations}</p></div>
                  <div><p className="text-xs text-slate-500">Brüt ödənilmiş məbləğ</p><p className="mt-1 text-lg font-semibold">{venue.grossPaidAZN} AZN</p></div>
                  <div><p className="text-xs text-slate-500">Reytinq</p><p className="mt-1 text-lg font-semibold">★ {venue.ratingAverage.toFixed(1)} <span className="text-xs font-normal text-slate-400">({venue.reviewCount})</span></p></div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div><p className="text-xs text-slate-500">İmtina payı</p><p className="mt-1 text-lg font-semibold">{formatRate(venue.cancellationRate)}</p></div>
                  <div><p className="text-xs text-slate-500">Gəlməmə payı</p><p className="mt-1 text-lg font-semibold">{formatRate(venue.noShowRate)}</p></div>
                  <div><p className="text-xs text-slate-500">Təkrar müştərilər</p><p className="mt-1 text-lg font-semibold">{venue.repeatCustomers} / {venue.identifiedCompletedCustomers}</p><p className="text-xs text-slate-500">{formatRate(venue.repeatCustomerRate)}</p></div>
                  <div><p className="text-xs text-slate-500">Yekun rezervasiyalar</p><p className="mt-1 text-lg font-semibold">{venue.terminalTableReservations}</p></div>
                  <div><p className="text-xs text-slate-500">Pik masa rezervasiya saatı</p><p className="mt-1 text-lg font-semibold">{venue.peakReservationHour === null ? "—" : `${String(venue.peakReservationHour).padStart(2, "0")}:00`}</p><p className="text-xs text-slate-500">{venue.peakReservationCount} rezervasiya · məkanın yerli vaxtı</p></div>
                </div>
                <p className="mt-4 text-xs text-slate-500">
                  Statuslar: təsdiqlənib {venue.tableReservationStatuses.confirmed} · oturdulub {venue.tableReservationStatuses.seated} · tamamlanıb {venue.tableReservationStatuses.completed} · imtina {venue.tableReservationStatuses.cancelled} · gəlməyib {venue.tableReservationStatuses.noShow} · vaxtı bitib {venue.tableReservationStatuses.expired}.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Gözləmə siyahısı: növbədə {venue.waitlistStatuses.waiting} · təklif edilib {venue.waitlistStatuses.offered} · qəbul edilib {venue.waitlistStatuses.accepted} · vaxtı bitib {venue.waitlistStatuses.expired} · ləğv edilib {venue.waitlistStatuses.cancelled}.
                </p>
                <p className="mt-3 text-xs text-slate-500">
                  Dövr ərzində {venue.periodReviewCount} yeni rəy · {venue.periodAverageReview === null ? "Dövr reytinqi yoxdur" : "Dövr reytinqi " + venue.periodAverageReview.toFixed(1) + "/5"}.
                  Təkrar müştəri göstəricisində təkrar müştəri ən azı iki tamamlanmış rezervasiyası olan hesabı müəyyən edilmiş müştəridir. Pik saat məkanın IANA vaxt qurşağı ilə hesablanır.
                </p>
              </article>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
