"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";

type VenueOption = { id: string; name: string };
type RestaurantTable = { id: string; name: string; capacity: number; minCapacity: number; area: string | null; isActive: boolean };
type OpeningHour = { weekday: number; opensAt: string | null; closesAt: string | null; isClosed: boolean };
type DayHours = { weekday: number; opensAt: string; closesAt: string; isClosed: boolean };
const DAYS = ["Bazar ertəsi", "Çərşənbə axşamı", "Çərşənbə", "Cümə axşamı", "Cümə", "Şənbə", "Bazar"];

export function RestaurantSetupManager() {
  const { user, firebaseUser } = useApp();
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [venueId, setVenueId] = useState("");
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [hours, setHours] = useState<DayHours[]>(Array.from({ length: 7 }, (_, weekday) => ({ weekday: (weekday + 1) % 7, opensAt: "10:00", closesAt: "23:00", isClosed: true })));
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("4");
  const [minCapacity, setMinCapacity] = useState("1");
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const headers = useCallback(async () => {
    const result: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) {
      const token = await firebaseUser.getIdToken().catch(() => "");
      if (token) result.Authorization = "Bearer " + token;
    }
    return result;
  }, [firebaseUser]);

  const load = useCallback(async () => {
    if (!venueId) return;
    setBusy(true);
    setMessage("");
    try {
      const requestHeaders = await headers();
      const [tableResponse, hoursResponse] = await Promise.all([
        fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/tables`, { cache: "no-store", headers: requestHeaders }),
        fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/opening-hours`, { cache: "no-store", headers: requestHeaders }),
      ]);
      const [tableData, hoursData] = await Promise.all([tableResponse.json(), hoursResponse.json()]);
      if (!tableResponse.ok) throw new Error(tableData?.message || "Masalar yüklənmədi.");
      if (!hoursResponse.ok) throw new Error(hoursData?.message || "İş saatları yüklənmədi.");
      setTables(tableData.items ?? []);
      const byDay = new Map<number, OpeningHour>((hoursData.items ?? []).map((item: OpeningHour) => [item.weekday, item]));
      setHours(Array.from({ length: 7 }, (_, index) => {
        const weekday = (index + 1) % 7;
        const item = byDay.get(weekday);
        return { weekday, opensAt: item?.opensAt ?? "10:00", closesAt: item?.closesAt ?? "23:00", isClosed: item?.isClosed ?? true };
      }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Məlumatlar yüklənmədi.");
    } finally {
      setBusy(false);
    }
  }, [venueId, headers]);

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

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function addTable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!venueId) return;
    setMessage("");
    const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/tables`, {
      method: "POST", headers: await headers(),
      body: JSON.stringify({ name, capacity: Number(capacity), minCapacity: Number(minCapacity), area: area || null }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) { setMessage(data?.message || "Masa əlavə edilmədi."); return; }
    setName(""); setArea(""); await load();
    setMessage("Masa əlavə edildi.");
  }

  async function deactivateTable(tableId: string) {
    const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/tables/${encodeURIComponent(tableId)}`, {
      method: "DELETE", headers: await headers(),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) { setMessage(data?.message || "Masa deaktiv edilmədi."); return; }
    await load();
    setMessage("Masa deaktiv edildi. Mövcud rezervasiyalar qorunur.");
  }

  async function saveHours() {
    setMessage("");
    const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/opening-hours`, {
      method: "PUT", headers: await headers(), body: JSON.stringify({ hours }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) { setMessage(data?.message || "İş saatları saxlanılmadı."); return; }
    setMessage("Həftəlik iş saatları saxlanıldı.");
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">RESTAURANT OPERATIONS</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Masa və iş saatları</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Müştərilərin real vaxtda masa bron edə bilməsi üçün əvvəlcə masaları və iş saatlarını qurun.</p>
      </div>
      <label className="mb-6 grid max-w-md gap-1.5 text-sm font-semibold">Restoran
        <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
          {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
        </select>
      </label>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold">Restoran masaları</h2>
          <form onSubmit={addTable} className="mt-4 grid gap-3">
            <input required value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Masa adı (məs. Masa 1)" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" />
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-xs">Maksimum qonaq<input type="number" min="1" max="50" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
              <label className="grid gap-1 text-xs">Minimum qonaq<input type="number" min="1" max="50" value={minCapacity} onChange={(e) => setMinCapacity(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
            </div>
            <input value={area} onChange={(e) => setArea(e.target.value)} maxLength={100} placeholder="Zona (məs. Terras, Zal)" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" />
            <button type="submit" disabled={!venueId} className="rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Masa əlavə et</button>
          </form>
          <ul className="mt-5 space-y-2">
            {tables.map((table) => (
              <li key={table.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div><p className="text-sm font-semibold">{table.name}</p><p className="text-xs text-slate-500">{table.minCapacity}-{table.capacity} nəfər · {table.area || "Ümumi zona"} · {table.isActive ? "Aktiv" : "Deaktiv"}</p></div>
                {table.isActive && <button type="button" onClick={() => void deactivateTable(table.id)} className="text-xs font-semibold text-rose-600">Deaktiv et</button>}
              </li>
            ))}
            {!tables.length && <li className="text-xs text-slate-500">{busy ? "Yüklənir..." : "Hələ masa əlavə edilməyib."}</li>}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold">Həftəlik iş saatları</h2>
          <div className="mt-4 space-y-3">
            {hours.map((day, index) => (
              <div key={day.weekday} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <span className="text-xs font-medium">{DAYS[index]}</span>
                <input aria-label="Açılış" type="time" disabled={day.isClosed} value={day.opensAt} onChange={(e) => setHours((current) => current.map((item) => item.weekday === day.weekday ? { ...item, opensAt: e.target.value } : item))} className="w-24 rounded-lg border border-slate-300 bg-transparent px-2 py-1.5 text-xs disabled:opacity-40 dark:border-slate-700" />
                <input aria-label="Bağlanış" type="time" disabled={day.isClosed} value={day.closesAt} onChange={(e) => setHours((current) => current.map((item) => item.weekday === day.weekday ? { ...item, closesAt: e.target.value } : item))} className="w-24 rounded-lg border border-slate-300 bg-transparent px-2 py-1.5 text-xs disabled:opacity-40 dark:border-slate-700" />
                <label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={day.isClosed} onChange={(e) => setHours((current) => current.map((item) => item.weekday === day.weekday ? { ...item, isClosed: e.target.checked } : item))} /> Bağlı</label>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => void saveHours()} disabled={!venueId || busy} className="mt-5 rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">İş saatlarını saxla</button>
        </section>
      </div>
      {venueId && (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-sm font-bold">İctimai QR menyu linki</h2>
            <p className="mt-1 break-all text-xs text-slate-500">/venues/{venueId}/menu</p>
          </div>
          <div className="flex gap-2">
            <Link href={`/venues/${venueId}/menu`} target="_blank" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700">Menyunu aç</Link>
            <button type="button" onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/venues/${venueId}/menu`)} className="rounded-lg bg-[#142D63] px-3 py-2 text-xs font-semibold text-white">Linki kopyala</button>
          </div>
          <p className="w-full text-xs text-slate-500">Bu link QR koduna çevrilərək masalarda istifadə oluna bilər. IS-TAG daxilində QR şəkli generasiyası hələ əlavə edilməyib.</p>
        </section>
      )}
      {message && <p role="status" className="mt-5 rounded-xl bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{message}</p>}
    </main>
  );
}
