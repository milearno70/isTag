"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";

type Entry = {
  id: string; reservationDate: string; requestedStart: string; requestedEnd: string; partySize: number;
  status: string; offerExpiresAt: string | null; venue: { name: string; slug: string };
  offeredTable: { name: string; area: string | null } | null;
};
type OfferResult = { bookingCode: string; qrToken: string };

export function MyWaitlist() {
  const { user, firebaseUser, openOtpModal } = useApp();
  const [items, setItems] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [offer, setOffer] = useState<OfferResult | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const headers = useCallback(async () => {
    const result: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) {
      const token = await firebaseUser.getIdToken().catch(() => "");
      if (token) result.Authorization = "Bearer " + token;
    }
    return result;
  }, [firebaseUser]);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/waitlist", { cache: "no-store", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.items)) {
        throw new Error(data?.message || "Gözləmə siyahısı yüklənmədi.");
      }
      setItems(data.items);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Şəbəkə xətası: gözləmə siyahısı yüklənmədi.");
    } finally {
      setBusy(false);
    }
  }, [user, headers]);

  useEffect(() => { if (user) void Promise.resolve().then(load); }, [user, load]);

  async function accept(id: string) {
    setMessage("");
    setOffer(null);
    setAcceptingId(id);
    try {
      const response = await fetch(`/api/v1/waitlist/${encodeURIComponent(id)}/accept`, { method: "POST", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.qrToken || !data?.bookingCode) {
        throw new Error(data?.message || "Təklifi qəbul etmək mümkün olmadı.");
      }
      setOffer({ bookingCode: data.bookingCode, qrToken: data.qrToken });
      setMessage("Masa təklifi qəbul edildi və rezervasiya təsdiqləndi.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Şəbəkə xətası: təklif qəbul edilmədi.");
      await load();
    } finally {
      setAcceptingId(null);
    }
  }

  if (!user) {
    return <main className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="text-2xl font-bold">Gözləmə siyahım</h1><p className="mt-2 text-sm text-slate-500">Gözləmə siyahısını görmək üçün daxil olun.</p><button onClick={() => openOtpModal()} className="mt-5 rounded-xl bg-[#142D63] px-5 py-2.5 text-sm font-semibold text-white">Daxil ol</button></main>;
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">WAITLIST</p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Gözləmə siyahım</h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Boş masa olduqda sizə 10 dəqiqəlik rezervasiya təklifi göndərilir.</p>
      {message && <p role="status" aria-live="polite" className="mt-5 rounded-xl bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{message}</p>}
      {offer && (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <p className="font-bold text-emerald-900 dark:text-emerald-200">Rezervasiya təsdiqləndi · {offer.bookingCode}</p>
          <code className="mt-2 block break-all text-xs text-emerald-800 dark:text-emerald-300">{offer.qrToken}</code>
          <button type="button" onClick={() => void navigator.clipboard.writeText(offer.qrToken).catch(() => setMessage("QR tokeni kopyalamaq mümkün olmadı."))} className="mt-2 rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-800">QR tokeni kopyala</button>
        </div>
      )}
      <div className="mt-6 space-y-3">
        {items.map((item) => (
          <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="font-bold">{item.venue.name}</h2><p className="mt-1 text-xs text-slate-500">{item.reservationDate.slice(0, 10)} · {new Date(item.requestedStart).toLocaleTimeString("az-AZ", { timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit" })} · {item.partySize} nəfər</p></div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-slate-800">{item.status}</span>
            </div>
            {item.status === "OFFERED" && item.offerExpiresAt && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/30">
                <p className="text-xs text-emerald-800 dark:text-emerald-300">Masa təklifi var: {item.offeredTable?.name ?? "Masa"} · son vaxt {new Date(item.offerExpiresAt).toLocaleTimeString("az-AZ", { timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit" })}</p>
                <button type="button" disabled={acceptingId === item.id} onClick={() => void accept(item.id)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:cursor-wait disabled:opacity-60">{acceptingId === item.id ? "Qəbul edilir..." : "Təklifi qəbul et"}</button>
              </div>
            )}
          </article>
        ))}
        {!items.length && <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">{busy ? "Yüklənir..." : "Gözləmə siyahısında qeydiniz yoxdur."}</p>}
      </div>
    </main>
  );
}
