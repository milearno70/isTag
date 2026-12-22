"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";

type VenueOption = { id: string; name: string; category: string };
type Policy = {
  defaultDurationMinutes: number;
  minimumDurationMinutes: number;
  maximumDurationMinutes: number;
  noShowGraceMinutes: number;
  customerCancellationCutoffMinutes: number;
  turnoverBufferMinutes: number;
};

const DEFAULT_POLICY: Policy = {
  defaultDurationMinutes: 120,
  minimumDurationMinutes: 60,
  maximumDurationMinutes: 240,
  noShowGraceMinutes: 15,
  customerCancellationCutoffMinutes: 60,
  turnoverBufferMinutes: 0,
};

export function TableReservationPolicyManager() {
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
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/v1/partner/venues", { cache: "no-store", headers: await headers() });
        const items = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(items)) {
          throw new Error(items?.message || "Restoran siyahısı yüklənmədi.");
        }
        const restaurants = (items as VenueOption[]).filter((venue) => venue.category === "RESTAURANT");
        if (cancelled) return;
        setVenues(restaurants);
        if (restaurants.length) setVenueId(restaurants[0].id);
        else setMessage("Hesabınıza bağlı restoran tapılmadı.");
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Restoran siyahısı yüklənmədi. Şəbəkəni yoxlayın.");
      }
    })();
    return () => { cancelled = true; };
  }, [user, headers]);

  useEffect(() => {
    if (!venueId) return;
    let cancelled = false;
    void (async () => {
      setBusy(true);
      setMessage("");
      const response = await fetch(
        `/api/v1/partner/venues/${encodeURIComponent(venueId)}/table-reservation-policy`,
        { cache: "no-store", headers: await headers() },
      );
      try {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.policy) {
          throw new Error(data?.message || "Masa rezervasiyası qaydalarını yükləmək mümkün olmadı.");
        }
        if (!cancelled) {
          setPolicy(data.policy as Policy);
          setIsDefault(Boolean(data.isDefault));
        }
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Şəbəkə xətası: qaydalar yüklənmədi.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [venueId, headers]);

  function update(key: keyof Policy, value: string) {
    const nextValue = Number(value);
    setPolicy((current) => {
      if (key === "defaultDurationMinutes") {
        return {
          ...current,
          defaultDurationMinutes: nextValue,
          minimumDurationMinutes: Math.min(current.minimumDurationMinutes, nextValue),
          maximumDurationMinutes: Math.max(current.maximumDurationMinutes, nextValue),
        };
      }
      return { ...current, [key]: nextValue };
    });
  }

  async function save() {
    if (!venueId) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/v1/partner/venues/${encodeURIComponent(venueId)}/table-reservation-policy`,
        { method: "PUT", headers: await headers(), body: JSON.stringify(policy) },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "Masa rezervasiyası qaydalarını saxlamaq mümkün olmadı.");
      setPolicy(data.policy as Policy);
      setIsDefault(false);
      setMessage("Restoran masa rezervasiyası qaydaları saxlanıldı.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Xəta baş verdi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto mt-8 max-w-4xl px-4 pb-10 sm:px-6">
      <div className="mb-5">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">RESTAURANT TABLE POLICY</p>
        <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">Masa rezervasiyası qaydaları</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Bu parametrlər yalnız restoran masa rezervasiyasına aiddir. Ziyafət zalı və tədbir rezervasiyalarının qaydaları ayrıca saxlanılır.
        </p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <label className="grid max-w-md gap-1.5 text-sm font-semibold">Restoran
          <select value={venueId} onChange={(event) => setVenueId(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
            {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
          </select>
        </label>
        {!venues.length && <p className="mt-4 text-sm text-slate-500">İdarə etdiyiniz restoran tapılmadı.</p>}
        {busy ? <p className="mt-5 text-sm text-slate-500">Qaydalar yüklənir...</p> : venueId && (
          <>
            {isDefault && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Restoran üçün standart qaydalar tətbiq olunur. Dəyərləri dəyişib yadda saxlayaraq öz siyasətinizi təyin edə bilərsiniz.</p>}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">Standart rezervasiya müddəti (dəqiqə)
                <select value={policy.defaultDurationMinutes} onChange={(event) => update("defaultDurationMinutes", event.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700">
                  {[60, 90, 120, 150, 180, 210, 240].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">Minimum müddət (dəqiqə)
                <select value={policy.minimumDurationMinutes} onChange={(event) => update("minimumDurationMinutes", event.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700">
                  {[60, 90, 120, 150, 180].filter((value) => value <= policy.defaultDurationMinutes).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">Maksimum müddət (dəqiqə)
                <select value={policy.maximumDurationMinutes} onChange={(event) => update("maximumDurationMinutes", event.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700">
                  {[120, 150, 180, 210, 240].filter((value) => value >= policy.defaultDurationMinutes).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">No-show güzəşt müddəti (dəqiqə)
                <input type="number" min="0" max="240" value={policy.noShowGraceMinutes} onChange={(event) => update("noShowGraceMinutes", event.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
              <label className="grid gap-1.5 text-sm sm:col-span-2">Müştərinin ləğv üçün son həddi (dəqiqə əvvəl)
                <input type="number" min="0" max="10080" value={policy.customerCancellationCutoffMinutes} onChange={(event) => update("customerCancellationCutoffMinutes", event.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
              <label className="grid gap-1.5 text-sm sm:col-span-2">Masa dəyişdirilməsi / təmizlənməsi üçün interval (dəqiqə)
                <input type="number" min="0" max="180" value={policy.turnoverBufferMinutes} onChange={(event) => update("turnoverBufferMinutes", event.target.value)} className="rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700" />
              </label>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              No-show başlanğıc vaxtından güzəşt müddəti keçdikdən sonra qeyd edilə bilər. Müştəri ləğvi göstərilən son həddə bağlanır; partnyor əməkdaşı rezervasiyanı başlanğıca qədər idarə edə bilər. Masa hazırlıq intervalı eyni masanın növbəti bronu üçün də nəzərə alınır. Bu qaydalar tədbir/zal rezervasiyasına tətbiq edilmir.
            </p>
            {message && <p role="status" aria-live="polite" className="mt-4 text-sm text-slate-600 dark:text-slate-300">{message}</p>}
            <button type="button" onClick={() => void save()} disabled={saving || busy} className="mt-5 rounded-xl bg-[#142D63] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? "Saxlanılır..." : "Masa qaydalarını saxla"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
