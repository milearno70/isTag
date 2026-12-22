"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { QRCodeSvg } from "./QRCodeSvg";

type Reservation = {
  id: string; bookingCode: string; reservationDate: string; startsAt: string; endsAt: string;
  partySize: number; status: string; customerNote: string | null;
  venue: { id: string; name: string; slug: string; coverUrl: string | null; timeZone: string };
  table: { name: string; area: string | null };
  qrCheckIn: { checkedInAt: string | null } | null;
};

export function MyTableReservations() {
  const { user, firebaseUser, openOtpModal } = useApp();
  const [items, setItems] = useState<Reservation[]>([]);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editPartySize, setEditPartySize] = useState("2");
  const [editBusy, setEditBusy] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [partySizeFilter, setPartySizeFilter] = useState("");
  const [startsAfter, setStartsAfter] = useState("");
  const [startsBefore, setStartsBefore] = useState("");
  const nextCursorRef = useRef<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const headers = useCallback(async () => {
    const result: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) {
      const token = await firebaseUser.getIdToken().catch(() => "");
      if (token) result.Authorization = "Bearer " + token;
    }
    return result;
  }, [firebaseUser]);

  const load = useCallback(async (reset = true) => {
    if (!user) return;
    setBusy(true);
    setMessage("");
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (statusFilter) params.set("status", statusFilter);
      if (partySizeFilter) params.set("partySize", partySizeFilter);
      if (startsAfter) params.set("startsAfter", new Date(startsAfter).toISOString());
      if (startsBefore) params.set("startsBefore", new Date(startsBefore).toISOString());
      params.set("pageSize", "25");
      if (!reset && nextCursorRef.current) params.set("cursor", nextCursorRef.current);
      const response = await fetch(`/api/v1/table-reservations?${params.toString()}`, { cache: "no-store", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.items)) {
        throw new Error(data?.message || "Rezervasiyalar yüklənmədi.");
      }
      setItems((current) => reset ? data.items : [...current, ...data.items]);
      nextCursorRef.current = data.nextCursor ?? null;
      setHasMore(Boolean(data.hasMore));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Rezervasiyalar yüklənmədi. Şəbəkəni yoxlayın.");
    } finally {
      setBusy(false);
    }
  }, [user, headers, from, to, statusFilter, partySizeFilter, startsAfter, startsBefore]);

  useEffect(() => { if (user) void Promise.resolve().then(() => load()); }, [user, load]);

  async function cancel(id: string) {
    setMessage("");
    try {
      const response = await fetch(`/api/v1/table-reservations/${encodeURIComponent(id)}/cancel`, { method: "POST", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "Ləğv etmək mümkün olmadı.");
      setMessage("Rezervasiya ləğv edildi.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Şəbəkə xətası: rezervasiya ləğv edilmədi.");
    }
  }

  function toVenueInput(value: string, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
  }
  function openEdit(item: Reservation) { setEditingId(item.id); setEditStart(toVenueInput(item.startsAt, item.venue.timeZone)); setEditEnd(toVenueInput(item.endsAt, item.venue.timeZone)); setEditPartySize(String(item.partySize)); }
  async function saveEdit(item: Reservation) {
    setEditBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/v1/table-reservations/${encodeURIComponent(item.id)}`, { method: "PATCH", headers: await headers(), body: JSON.stringify({ date: editStart.slice(0, 10), startTime: editStart.slice(11, 16), endTime: editEnd.slice(11, 16), partySize: Number(editPartySize) }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) setMessage(data?.message || "Rezervasiyanı dəyişmək mümkün olmadı.");
      else { setEditingId(""); setMessage("Rezervasiya yeniləndi."); await load(); }
    } catch { setMessage("Şəbəkə xətası: dəyişiklik təsdiqlənmədi. Siyahını yeniləyin."); }
    finally { setEditBusy(false); }
  }

  async function revealToken(id: string) {
    const response = await fetch(`/api/v1/table-reservations/${encodeURIComponent(id)}/qr-token`, { method: "POST", headers: await headers() });
    const data = await response.json().catch(() => null);
    if (!response.ok) { setMessage(data?.message || "QR tokenini almaq mümkün olmadı."); return; }
    setTokens((current) => ({ ...current, [id]: data.qrToken }));
  }

  if (!user) return <main className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="text-2xl font-bold">Masa rezervasiyalarım</h1><p className="mt-2 text-sm text-slate-500">Rezervasiyalarınızı görmək üçün daxil olun.</p><button onClick={() => openOtpModal()} className="mt-5 rounded-xl bg-[#142D63] px-5 py-2.5 text-sm font-semibold text-white">Daxil ol</button></main>;

  return (
    <main className="mx-auto min-h-[70vh] max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">MY TABLE BOOKINGS</p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Masa rezervasiyalarım</h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Bron kodları, masa məlumatları və check-in tokenləri.</p>
      {message && <p role="status" className="mt-5 rounded-xl bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{message}</p>}
      <form onSubmit={(event) => { event.preventDefault(); void load(); }} className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="grid gap-1 text-xs">Başlanğıc<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Son tarix<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"><option value="">Bütün statuslar</option>{["HELD","CONFIRMED","SEATED","COMPLETED","CANCELLED","EXPIRED","NO_SHOW"].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="grid gap-1 text-xs">Başlama vaxtı (sonra)<input type="datetime-local" value={startsAfter} onChange={(event) => setStartsAfter(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Başlama vaxtı (əvvəl)<input type="datetime-local" value={startsBefore} onChange={(event) => setStartsBefore(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Qonaq sayı<input type="number" min={1} max={30} value={partySizeFilter} onChange={(event) => setPartySizeFilter(event.target.value)} placeholder="Hamısı" className="w-24 rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white">Filtrlə</button>
      </form>
      <div className="mt-6 space-y-5">
        {Object.entries(items.reduce<Record<string, Reservation[]>>((groups, item) => { (groups[item.reservationDate.slice(0, 10)] ??= []).push(item); return groups; }, {})).map(([day, dayItems]) => (
          <section key={day} className="space-y-4">
            <h2 className="border-b border-slate-200 pb-2 text-sm font-bold text-slate-700 dark:border-slate-800 dark:text-slate-200">{new Date(day + "T12:00:00").toLocaleDateString("az-AZ", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
            {dayItems.map((item) => (
          <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Link href={`/venues/${item.venue.id}`} className="font-bold text-slate-900 hover:underline dark:text-white">{item.venue.name}</Link>
                <p className="mt-1 text-xs text-slate-500">{item.table.name} · {item.table.area || "Ümumi zona"} · {item.partySize} nəfər</p>
                <p className="mt-1 text-xs text-slate-500">{item.reservationDate.slice(0, 10)} · {new Date(item.startsAt).toLocaleTimeString("az-AZ", { timeZone: item.venue.timeZone, hour: "2-digit", minute: "2-digit" })}–{new Date(item.endsAt).toLocaleTimeString("az-AZ", { timeZone: item.venue.timeZone, hour: "2-digit", minute: "2-digit" })}</p>
                <p className="mt-2 text-xs font-semibold">Bron kodu: {item.bookingCode}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-slate-800">{item.status}</span>
            </div>
            {item.status === "CONFIRMED" && !item.qrCheckIn?.checkedInAt && (
              <div className="mt-4 rounded-xl bg-[#F8F5EC] p-3 dark:bg-slate-800">
                {tokens[item.id] ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-start">
                      <QRCodeSvg value={tokens[item.id]} label={"Check-in QR kodu " + item.bookingCode} size={176} />
                      <div>
                        <p className="text-xs font-semibold">Birdəfəlik check-in QR kodu</p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Restoran əməkdaşı bu kodu skan edə bilər. QR token yalnız bir dəfə istifadə olunur.</p>
                        <code className="mt-3 block break-all rounded-lg bg-white p-2 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-200">{tokens[item.id]}</code>
                        <button type="button" onClick={() => void navigator.clipboard.writeText(tokens[item.id])} className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-600">Tokeni kopyala</button>
                      </div>
                    </div>
                  </>
                ) : <button type="button" onClick={() => void revealToken(item.id)} className="text-xs font-semibold text-[#153375] dark:text-[#F2B84B]">Check-in tokenini göstər</button>}
              </div>
            )}
            {item.qrCheckIn?.checkedInAt && <p className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Check-in tamamlanıb.</p>}
            {item.status === "CONFIRMED" && new Date(item.startsAt) > new Date() && <button type="button" onClick={() => editingId === item.id ? setEditingId("") : openEdit(item)} className="mt-4 mr-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Rezervasiyanı dəyiş</button>}
            {editingId === item.id && <form onSubmit={(event) => { event.preventDefault(); void saveEdit(item); }} className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 sm:grid-cols-3">
              <label className="grid gap-1 text-xs">Başlanğıc vaxtı<input required type="datetime-local" value={editStart} onChange={(event) => setEditStart(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-600" /></label>
              <label className="grid gap-1 text-xs">Bitmə vaxtı<input required type="datetime-local" value={editEnd} onChange={(event) => setEditEnd(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-600" /></label>
              <label className="grid gap-1 text-xs">Qonaq sayı<input required type="number" min={1} max={30} value={editPartySize} onChange={(event) => setEditPartySize(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-600" /></label>
              <button type="submit" disabled={editBusy} className="rounded-lg bg-[#142D63] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-3">{editBusy ? "Yenilənir..." : "Dəyişikliyi yadda saxla"}</button>
            </form>}
            {item.status === "CONFIRMED" && new Date(item.startsAt) > new Date() && <button type="button" onClick={() => void cancel(item.id)} className="mt-4 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">Rezervasiyanı ləğv et</button>}
          </article>
            ))}
          </section>
        ))}
        {!items.length && <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">{busy ? "Yüklənir..." : "Bu filtrlərə uyğun rezervasiya yoxdur."}</p>}
        {hasMore && <button type="button" disabled={busy} onClick={() => void load(false)} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-50">{busy ? "Yüklənir..." : "Daha çox rezervasiya yüklə"}</button>}
      </div>
    </main>
  );
}
