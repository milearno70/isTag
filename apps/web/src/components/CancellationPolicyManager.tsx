"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";

type VenueOption = { id: string; name: string };
type Policy = { freeCancellationDays: number; refundBeforeDeadlinePct: number; refundAfterDeadlinePct: number; noShowRefundPct: number };

const DEFAULT_POLICY: Policy = { freeCancellationDays: 7, refundBeforeDeadlinePct: 100, refundAfterDeadlinePct: 0, noShowRefundPct: 0 };

export function CancellationPolicyManager() {
  const { user, firebaseUser } = useApp();
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [venueId, setVenueId] = useState("");
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY);
  const [isDefault, setIsDefault] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const headers = useCallback(async () => {
    const result: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) {
      const token = await firebaseUser.getIdToken().catch(() => "");
      if (token) result.Authorization = "Bearer " + token;
    }
    return result;
  }, [firebaseUser]);

  useEffect(() => {
    if (user?.role !== "PARTNER") return;
    void (async () => {
      const response = await fetch("/api/v1/partner/venues", { cache: "no-store", headers: await headers() });
      if (!response.ok) return;
      const items = await response.json() as VenueOption[];
      setVenues(items);
      if (items.length) setVenueId(items[0].id);
    })();
  }, [user, headers]);

  useEffect(() => {
    if (!venueId) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setBusy(true);
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/cancellation-policy`, { cache: "no-store", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!cancelled && response.ok) {
        setPolicy(data.policy);
        setIsDefault(Boolean(data.isDefault));
      }
      if (!cancelled) setBusy(false);
    });
    return () => { cancelled = true; };
  }, [venueId, headers]);

  async function save() {
    if (!venueId) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/cancellation-policy`, {
        method: "PUT",
        headers: await headers(),
        body: JSON.stringify(policy),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "Qaydaları saxlamaq mümkün olmadı.");
      setPolicy(data.policy);
      setIsDefault(false);
      setMessage("Ləğv və refund qaydaları saxlanıldı.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Xəta baş verdi.");
    } finally {
      setSaving(false);
    }
  }

  const update = (key: keyof Policy, value: string) => setPolicy((current) => ({ ...current, [key]: Number(value) }));

  return (
    <main className="mx-auto min-h-[70vh] max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">BOOKING POLICY</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Ləğv və refund qaydaları</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Müştəri rezervasiyanı ləğv etdikdə ödənilmiş məbləğin hansı faizinin geri qaytarılacağını təyin edin.</p>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <label className="grid max-w-md gap-1.5 text-sm font-semibold">Məkan
          <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
            {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
          </select>
        </label>
        {busy ? <p className="mt-5 text-sm text-slate-500">Qaydalar yüklənir...</p> : (
          <>
            {isDefault && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Hazırda standart qaydalar tətbiq olunur: 7 gün əvvələdək 100% refund, daha gec 0%. Öz qaydanızı yadda saxlayın.</p>}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">Pulsuz ləğv üçün minimum gün
                <input type="number" min="0" max="365" value={policy.freeCancellationDays} onChange={(e) => update("freeCancellationDays", e.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
              <label className="grid gap-1.5 text-sm">Son tarixdən əvvəl refund (%)
                <input type="number" min="0" max="100" value={policy.refundBeforeDeadlinePct} onChange={(e) => update("refundBeforeDeadlinePct", e.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
              <label className="grid gap-1.5 text-sm">Son tarixdən sonra refund (%)
                <input type="number" min="0" max="100" value={policy.refundAfterDeadlinePct} onChange={(e) => update("refundAfterDeadlinePct", e.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
              <label className="grid gap-1.5 text-sm">No-show refund (%) · no-show emalı ayrıca mərhələdə
                <input type="number" min="0" max="100" value={policy.noShowRefundPct} onChange={(e) => update("noShowRefundPct", e.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
            </div>
            <p className="mt-4 text-xs text-slate-500">Refund faizi yalnız uğurla ödənilmiş məbləğə tətbiq edilir. Stripe refund avtomatik emal edilir; Epoint refund admin tərəfindən manual tamamlanmalıdır. No-show faizi saxlanılır, lakin avtomatik refund tətbiqi hələ aktiv deyil.</p>
            {message && <p role="status" className="mt-4 text-sm text-slate-600 dark:text-slate-300">{message}</p>}
            <button type="button" onClick={() => void save()} disabled={saving || !venueId} className="mt-5 rounded-xl bg-[#142D63] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saxlanılır..." : "Qaydaları saxla"}</button>
          </>
        )}
      </section>
    </main>
  );
}
