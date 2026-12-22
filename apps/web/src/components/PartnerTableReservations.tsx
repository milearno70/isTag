"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { QRCodeScanner } from "./QRCodeScanner";

type InternalNote = { id: string; body: string; createdAt: string; author: { id: string; name: string } };
type SpecialHour = { id: string; date: string; isClosed: boolean; opensAt: string | null; closesAt: string | null; note: string | null };

type Reservation = {
  id: string; bookingCode: string; reservationDate: string; startsAt: string; endsAt: string;
  partySize: number; status: string; source?: string; customerName?: string | null; customerPhone?: string | null;
  venue: { name: string; timeZone: string }; table: { name: string; area: string | null };
  user: { name: string; phone: string } | null;
};

function bakuToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

export function PartnerTableReservations() {
  const { user, firebaseUser } = useApp();
  const [items, setItems] = useState<Reservation[]>([]);
  const [venues, setVenues] = useState<Array<{ id: string; name: string; timeZone: string }>>([]);
  const [walkInVenueId, setWalkInVenueId] = useState("");
  const [specialHoursVenueId, setSpecialHoursVenueId] = useState("");
  const [specialHours, setSpecialHours] = useState<SpecialHour[]>([]);
  const [specialDate, setSpecialDate] = useState(bakuToday());
  const [specialClosed, setSpecialClosed] = useState(false);
  const [specialOpensAt, setSpecialOpensAt] = useState("18:00");
  const [specialClosesAt, setSpecialClosesAt] = useState("23:00");
  const [specialNote, setSpecialNote] = useState("");
  const [specialBusy, setSpecialBusy] = useState(false);
  const [specialMessage, setSpecialMessage] = useState("");
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInPartySize, setWalkInPartySize] = useState("2");
  const [walkInBusy, setWalkInBusy] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editPartySize, setEditPartySize] = useState("2");
  const [editBusy, setEditBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState("");
  const [notesOpenId, setNotesOpenId] = useState("");
  const [notesByReservation, setNotesByReservation] = useState<Record<string, InternalNote[]>>({});
  const [noteDraft, setNoteDraft] = useState("");
  const [notesBusy, setNotesBusy] = useState(false);
  const [from, setFrom] = useState(bakuToday());
  const [to, setTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [partySizeFilter, setPartySizeFilter] = useState("");
  const [startsAfter, setStartsAfter] = useState("");
  const [startsBefore, setStartsBefore] = useState("");
  const [venueFilter, setVenueFilter] = useState("");
  const nextCursorRef = useRef<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [token, setToken] = useState("");
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const headers = useCallback(async () => {
    const result: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) {
      const value = await firebaseUser.getIdToken().catch(() => "");
      if (value) result.Authorization = "Bearer " + value;
    }
    return result;
  }, [firebaseUser]);

  const loadSpecialHours = useCallback(async () => {
    if (!specialHoursVenueId) { setSpecialHours([]); return; }
    setSpecialBusy(true);
    const fromDate = bakuToday();
    const toDate = new Date(fromDate + "T00:00:00.000Z");
    toDate.setUTCDate(toDate.getUTCDate() + 365);
    try {
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(specialHoursVenueId)}/special-hours?from=${fromDate}&to=${toDate.toISOString().slice(0, 10)}`, { cache: "no-store", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (response.ok) setSpecialHours(data.items ?? []);
      else setSpecialMessage(data?.message || "Xüsusi iş saatları yüklənmədi.");
    } catch { setSpecialMessage("Xüsusi iş saatları yüklənmədi. Şəbəkəni yoxlayın."); }
    finally { setSpecialBusy(false); }
  }, [specialHoursVenueId, headers]);

  useEffect(() => { void Promise.resolve().then(loadSpecialHours); }, [loadSpecialHours]);

  async function saveSpecialHour(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!specialHoursVenueId) return;
    setSpecialBusy(true); setSpecialMessage("");
    try {
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(specialHoursVenueId)}/special-hours`, {
        method: "PUT", headers: await headers(),
        body: JSON.stringify({ date: specialDate, isClosed: specialClosed, opensAt: specialClosed ? null : specialOpensAt, closesAt: specialClosed ? null : specialClosesAt, note: specialNote }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) setSpecialMessage(data?.message || "Xüsusi iş saatı saxlanmadı.");
      else {
        setSpecialHours((current) => [...current.filter((item) => item.date.slice(0, 10) !== specialDate), data.item].sort((a, b) => a.date.localeCompare(b.date)));
        setSpecialMessage("Xüsusi iş saatı saxlanıldı. Bu tarixdə həftəlik qrafiki əvəz edir.");
        setSpecialNote("");
      }
    } catch { setSpecialMessage("Şəbəkə xətası: xüsusi iş saatı saxlanmadı."); }
    finally { setSpecialBusy(false); }
  }

  async function deleteSpecialHour(date: string) {
    if (!specialHoursVenueId) return;
    setSpecialBusy(true); setSpecialMessage("");
    try {
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(specialHoursVenueId)}/special-hours?date=${date}`, { method: "DELETE", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok) setSpecialMessage(data?.message || "Xüsusi iş saatı silinmədi.");
      else { setSpecialHours((current) => current.filter((item) => item.date.slice(0, 10) !== date)); setSpecialMessage("Xüsusi qrafik silindi; həftəlik qrafik yenidən tətbiq olunur."); }
    } catch { setSpecialMessage("Şəbəkə xətası: xüsusi iş saatı silinmədi."); }
    finally { setSpecialBusy(false); }
  }

  const load = useCallback(async (reset = true) => {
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
      if (venueFilter) params.set("venueId", venueFilter);
      params.set("pageSize", "50");
      if (!reset && nextCursorRef.current) params.set("cursor", nextCursorRef.current);
      const response = await fetch(`/api/v1/partner/table-reservations?${params.toString()}`, { cache: "no-store", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.items)) {
        throw new Error(data?.message || "Rezervasiyalar yüklənmədi.");
      }
      setItems((current) => reset ? data.items : [...current, ...data.items]);
      nextCursorRef.current = data.nextCursor ?? null;
      setHasMore(Boolean(data.hasMore));
      setVenues(Array.isArray(data.venues) ? data.venues : []);
      setWalkInVenueId((current) => current || data.venues?.[0]?.id || "");
      setSpecialHoursVenueId((current) => current || data.venues?.[0]?.id || "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Rezervasiyalar yüklənmədi. Şəbəkəni yoxlayın.");
    } finally {
      setBusy(false);
    }
  }, [from, to, statusFilter, partySizeFilter, venueFilter, startsAfter, startsBefore, headers]);

  useEffect(() => { if (user?.role === "PARTNER") void Promise.resolve().then(() => load()); }, [user, load]);

  async function registerWalkIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!walkInVenueId) { setMessage("Əvvəlcə restoran seçin."); return; }
    setWalkInBusy(true);
    try {
      const requestHeaders = await headers();
      requestHeaders["Idempotency-Key"] = crypto.randomUUID();
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(walkInVenueId)}/walk-ins`, {
        method: "POST", headers: requestHeaders,
        body: JSON.stringify({ customerName: walkInName, customerPhone: walkInPhone || undefined, partySize: Number(walkInPartySize) }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) setMessage(data?.message || "Walk-in qeydiyyatı alınmadı.");
      else {
        setWalkInName("");
        setWalkInPhone("");
        setMessage("Walk-in qeydiyyatı tamamlandı. Masa avtomatik seçildi və əməliyyat audit jurnalına yazıldı.");
        await load();
      }
    } catch {
      setMessage("Şəbəkə xətası: walk-in qeydiyyatı təsdiqlənmədi. Rezervasiya siyahısını yeniləyərək yoxlayın.");
    } finally {
      setWalkInBusy(false);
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
      const response = await fetch(`/api/v1/partner/table-reservations/${encodeURIComponent(item.id)}`, { method: "PATCH", headers: await headers(), body: JSON.stringify({ date: editStart.slice(0, 10), startTime: editStart.slice(11, 16), endTime: editEnd.slice(11, 16), partySize: Number(editPartySize) }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) setMessage(data?.message || "Rezervasiyanı dəyişmək mümkün olmadı.");
      else { setEditingId(""); setMessage("Rezervasiya yeniləndi və dəyişiklik audit jurnalına yazıldı."); await load(); }
    } catch { setMessage("Şəbəkə xətası: dəyişiklik təsdiqlənmədi. Siyahını yeniləyin."); }
    finally { setEditBusy(false); }
  }

  async function toggleNotes(item: Reservation) {
    if (notesOpenId === item.id) { setNotesOpenId(""); return; }
    setNotesOpenId(item.id);
    setNoteDraft("");
    setNotesBusy(true);
    try {
      const response = await fetch(`/api/v1/partner/table-reservations/${encodeURIComponent(item.id)}/notes`, { headers: await headers(), cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) setMessage(data?.message || "Daxili qeydlər yüklənmədi.");
      else setNotesByReservation((current) => ({ ...current, [item.id]: data.items ?? [] }));
    } catch { setMessage("Daxili qeydlər yüklənmədi. Şəbəkəni yoxlayın."); }
    finally { setNotesBusy(false); }
  }

  async function saveInternalNote(item: Reservation) {
    setNotesBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/v1/partner/table-reservations/${encodeURIComponent(item.id)}/notes`, {
        method: "POST", headers: await headers(), body: JSON.stringify({ body: noteDraft }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) setMessage(data?.message || "Daxili qeyd saxlanmadı.");
      else {
        setNotesByReservation((current) => ({ ...current, [item.id]: [data, ...(current[item.id] ?? [])] }));
        setNoteDraft("");
        setMessage("Daxili qeyd yalnız restoran əməkdaşları üçün saxlanıldı.");
      }
    } catch { setMessage("Şəbəkə xətası: daxili qeyd saxlanmadı."); }
    finally { setNotesBusy(false); }
  }

  async function changeStatus(id: string, action: "SEAT" | "COMPLETE") {
    setStatusBusyId(id);
    setMessage("");
    try {
      const response = await fetch(`/api/v1/partner/table-reservations/${encodeURIComponent(id)}/status`, {
        method: "POST", headers: await headers(), body: JSON.stringify({ action }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) setMessage(data?.message || "Status dəyişdirilə bilmədi.");
      else {
        setMessage(action === "SEAT" ? "Qonaq əyləşdirildi və əməliyyat audit jurnalına yazıldı." : "Ziyarət tamamlandı və audit jurnalına yazıldı.");
        await load();
      }
    } catch {
      setMessage("Şəbəkə xətası: status dəyişiklik təsdiqlənmədi. Siyahını yeniləyin.");
    } finally {
      setStatusBusyId("");
    }
  }

  async function checkIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.trim() || checkInBusy) return;
    setMessage("");
    setCheckInBusy(true);
    try {
      const response = await fetch("/api/v1/qr/check-in", { method: "POST", headers: await headers(), body: JSON.stringify({ token: token.trim() }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) { setMessage(data?.message || "QR check-in uğursuz oldu."); return; }
      setToken("");
      setMessage("Check-in tamamlandı: " + data.bookingCode + ", " + data.table + ".");
      await load();
    } catch {
      setMessage("Şəbəkə xətası: check-in təsdiqlənmədi. Rezervasiya siyahısını yeniləyin.");
    } finally {
      setCheckInBusy(false);
    }
  }

  async function action(id: string, kind: "cancel" | "no-show") {
    setMessage("");
    const path = kind === "cancel" ? `/api/v1/partner/table-reservations/${encodeURIComponent(id)}/cancel` : `/api/v1/table-reservations/${encodeURIComponent(id)}/no-show`;
    const response = await fetch(path, { method: "POST", headers: await headers() });
    const data = await response.json().catch(() => null);
    if (!response.ok) { setMessage(data?.message || "Əməliyyat alınmadı."); return; }
    setMessage(kind === "cancel" ? "Rezervasiya ləğv edildi." : "No-show statusu qeydə alındı.");
    await load();
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">PARTNER BOOKINGS</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Restoran rezervasiyaları</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Müştəri bronlarını izləyin, QR token ilə check-in edin və no-show/ləğv statuslarını idarə edin.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="grid gap-1 text-xs">Başlanğıc<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Son tarix<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Restoran<select value={venueFilter} onChange={(e) => setVenueFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"><option value="">Bütün restoranlar</option>{venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}</select></label>
        <label className="grid gap-1 text-xs">Status<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"><option value="">Bütün statuslar</option>{["HELD","CONFIRMED","SEATED","COMPLETED","CANCELLED","EXPIRED","NO_SHOW"].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="grid gap-1 text-xs">Başlama vaxtı (sonra)<input type="datetime-local" value={startsAfter} onChange={(e) => setStartsAfter(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Başlama vaxtı (əvvəl)<input type="datetime-local" value={startsBefore} onChange={(e) => setStartsBefore(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <label className="grid gap-1 text-xs">Qonaq sayı<input type="number" min={1} max={30} value={partySizeFilter} onChange={(e) => setPartySizeFilter(e.target.value)} placeholder="Hamısı" className="w-24 rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white">Yenilə</button>
      </form>

      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Xüsusi iş saatları, bayramlar və bağlanmalar</h2>
          <p className="mt-1 text-xs text-slate-500">Tarixə aid qrafik həftəlik iş saatlarını əvəz edir. Bağlanma və gecəyarısından sonrakı saatlar dəstəklənir. Bağlanma mövcud rezervasiyaları avtomatik ləğv etmir.</p>
        </div>
        <div className="mb-3 grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-xs">Restoran
            <select value={specialHoursVenueId} onChange={(event) => setSpecialHoursVenueId(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700">
              <option value="">Restoran seçin</option>{venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name} ({venue.timeZone})</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs">Tarix ({venues.find((venue) => venue.id === specialHoursVenueId)?.timeZone ?? "restoranın yerli vaxtı"})
            <input data-testid="special-hours-date" type="date" required value={specialDate} onChange={(event) => setSpecialDate(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" />
          </label>
        </div>
        <form onSubmit={saveSpecialHour} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
            <input data-testid="special-hours-closed" type="checkbox" checked={specialClosed} onChange={(event) => setSpecialClosed(event.target.checked)} />
            Bütün gün bağlıdır (bayram, təmir və ya istirahət)
          </label>
          {!specialClosed && <>
            <label className="grid gap-1 text-xs">Açılış vaxtı<input type="time" required value={specialOpensAt} onChange={(event) => setSpecialOpensAt(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
            <label className="grid gap-1 text-xs">Bağlanış vaxtı<input type="time" required value={specialClosesAt} onChange={(event) => setSpecialClosesAt(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
          </>}
          <label className="grid gap-1 text-xs sm:col-span-2">Qeyd (istəyə bağlı)<input data-testid="special-hours-note" maxLength={250} value={specialNote} onChange={(event) => setSpecialNote(event.target.value)} placeholder="Məsələn: Novruz bayramı" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" /></label>
          <div className="flex items-end"><button data-testid="special-hours-save" type="submit" disabled={specialBusy || !specialHoursVenueId} className="rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{specialBusy ? "Saxlanılır..." : "Xüsusi qrafiki saxla"}</button></div>
        </form>
        {specialMessage && <p role="status" className="mt-2 text-xs text-slate-600 dark:text-slate-300">{specialMessage}</p>}
        <div className="mt-4 space-y-2">
          {specialBusy && <p className="text-xs text-slate-500">Xüsusi qrafik yüklənir...</p>}
          {!specialBusy && specialHours.length === 0 && <p className="text-xs text-slate-500">Növbəti 365 gün üçün xüsusi qrafik yoxdur.</p>}
          {specialHours.map((item) => <div key={item.id} data-testid={`special-hours-row-${item.date.slice(0, 10)}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
            <div><strong>{item.date.slice(0, 10)}</strong><span className="ml-2">{item.isClosed ? "Bağlıdır" : `${item.opensAt}–${item.closesAt}`}</span>{item.note && <span className="ml-2 text-slate-500">{item.note}</span>}</div>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setSpecialDate(item.date.slice(0, 10)); setSpecialClosed(item.isClosed); setSpecialOpensAt(item.opensAt ?? "18:00"); setSpecialClosesAt(item.closesAt ?? "23:00"); setSpecialNote(item.note ?? ""); }} className="rounded-lg border border-slate-300 px-2 py-1">Düzəlt</button>
              <button data-testid="special-hours-delete" type="button" disabled={specialBusy} onClick={() => void deleteSpecialHour(item.date.slice(0, 10))} className="rounded-lg border border-rose-200 px-2 py-1 text-rose-700 disabled:opacity-50">Sil</button>
            </div>
          </div>)}
        </div>
      </section>

      <form onSubmit={registerWalkIn} className="mb-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Walk-in qeydiyyatı</p>
          <p className="mt-1 text-xs text-slate-500">Restorana artıq gəlmiş qonağı qeyd edin. Uyğun masa avtomatik seçilir.</p>
        </div>
        <label className="grid gap-1 text-xs">Restoran
          <select required value={walkInVenueId} onChange={(e) => setWalkInVenueId(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700">
            <option value="">Restoran seçin</option>
            {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs">Qonağın adı
          <input required maxLength={160} value={walkInName} onChange={(e) => setWalkInName(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" />
        </label>
        <label className="grid gap-1 text-xs">Telefon (istəyə bağlı)
          <input type="tel" value={walkInPhone} onChange={(e) => setWalkInPhone(e.target.value)} placeholder="+994..." className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" />
        </label>
        <label className="grid gap-1 text-xs">Qonaq sayı
          <input type="number" min={1} max={30} required value={walkInPartySize} onChange={(e) => setWalkInPartySize(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700" />
        </label>
        <button type="submit" disabled={walkInBusy || !walkInVenueId} className="rounded-lg bg-[#142D63] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2">
          {walkInBusy ? "Qeydiyyat..." : "Walk-in qeydiyyatını tamamla"}
        </button>
      </form>

      <section className="mb-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="qr-checkin-heading">
        <div>
          <h2 id="qr-checkin-heading" className="font-semibold text-slate-900 dark:text-white">QR check-in</h2>
          <p className="mt-1 text-xs text-slate-500">Kamera ilə skan edin və ya müştərinin birdəfəlik tokenini əl ilə daxil edin. Server tokeni bir dəfəlik yoxlayır.</p>
        </div>
        <QRCodeScanner onDetected={(value) => { setToken(value); setMessage("QR token oxundu. Check-in üçün təsdiq düyməsini basın."); }} />
        <form onSubmit={checkIn} className="flex flex-col gap-3 sm:flex-row">
          <input required value={token} onChange={(e) => setToken(e.target.value)} aria-label="Müştərinin birdəfəlik QR tokeni" autoComplete="off" spellCheck={false} placeholder="Müştərinin QR tokenini daxil edin" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700" />
          <button type="submit" disabled={checkInBusy || !token.trim()} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{checkInBusy ? "Yoxlanılır..." : "QR check-in"}</button>
        </form>
      </section>
      {message && <p role="status" className="mb-5 rounded-xl bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{message}</p>}
      <div className="space-y-5">
        {Object.entries(items.reduce<Record<string, Reservation[]>>((groups, item) => { (groups[item.reservationDate.slice(0, 10)] ??= []).push(item); return groups; }, {})).map(([day, dayItems]) => (
          <section key={day} className="space-y-3">
            <h2 className="border-b border-slate-200 pb-2 text-sm font-bold text-slate-700 dark:border-slate-800 dark:text-slate-200">{new Date(day + "T12:00:00").toLocaleDateString("az-AZ", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
            {dayItems.map((item) => (
          <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">{item.venue.name} · {item.table.name}</p>
                <p className="mt-1 text-xs text-slate-500">{item.reservationDate} · {new Date(item.startsAt).toLocaleTimeString("az-AZ", { timeZone: item.venue.timeZone, hour: "2-digit", minute: "2-digit" })}–{new Date(item.endsAt).toLocaleTimeString("az-AZ", { timeZone: item.venue.timeZone, hour: "2-digit", minute: "2-digit" })} · {item.partySize} nəfər</p>
                <p className="mt-1 text-xs text-slate-500">{item.user?.name ?? item.customerName ?? "Walk-in"} · {item.user?.phone ?? item.customerPhone ?? "Telefon yoxdur"} · {item.bookingCode}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-slate-800">{item.status}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void toggleNotes(item)} className="rounded-lg border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700">Daxili qeyd</button>
              {["CONFIRMED", "HELD"].includes(item.status) && new Date(item.startsAt) > new Date() && <button type="button" onClick={() => editingId === item.id ? setEditingId("") : openEdit(item)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">Dəyişdir</button>}
              {item.status === "CONFIRMED" && <button type="button" disabled={statusBusyId === item.id} onClick={() => void changeStatus(item.id, "SEAT")} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700">{statusBusyId === item.id ? "Yenilənir..." : "Əyləşdir"}</button>}
              {item.status === "SEATED" && <button type="button" disabled={statusBusyId === item.id} onClick={() => void changeStatus(item.id, "COMPLETE")} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700">{statusBusyId === item.id ? "Yenilənir..." : "Tamamla"}</button>}
              {item.status === "CONFIRMED" && <button type="button" onClick={() => void action(item.id, "cancel")} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700">Ləğv et</button>}
              {item.status === "CONFIRMED" && new Date(item.endsAt) <= new Date() && <button type="button" onClick={() => void action(item.id, "no-show")} className="rounded-lg border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-700">No-show qeyd et</button>}
            </div>
            {notesOpenId === item.id && <section className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-900 dark:bg-indigo-950/20">
              <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">Yalnız restoran əməkdaşları görə bilər</p>
              <div className="mt-2 space-y-2">
                {(notesByReservation[item.id] ?? []).map((note) => <div key={note.id} className="rounded-lg bg-white p-2 text-sm dark:bg-slate-900">
                  <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">{note.body}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{note.author.name} · {new Date(note.createdAt).toLocaleString("az-AZ")}</p>
                </div>)}
                {!notesBusy && !(notesByReservation[item.id] ?? []).length && <p className="text-xs text-slate-500">Hələ daxili qeyd yoxdur.</p>}
                {notesBusy && <p className="text-xs text-slate-500">Yüklənir...</p>}
              </div>
              <form onSubmit={(event) => { event.preventDefault(); void saveInternalNote(item); }} className="mt-3 grid gap-2">
                <textarea required maxLength={2000} value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} rows={3} placeholder="Yalnız əməkdaşların görəcəyi qeyd..." className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm dark:border-indigo-900 dark:bg-slate-900" />
                <button type="submit" disabled={notesBusy || !noteDraft.trim()} className="justify-self-start rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{notesBusy ? "Saxlanılır..." : "Daxili qeydi əlavə et"}</button>
              </form>
            </section>}
            {editingId === item.id && <form onSubmit={(event) => { event.preventDefault(); void saveEdit(item); }} className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 sm:grid-cols-3">
              <label className="grid gap-1 text-xs">Başlanğıc vaxtı<input required type="datetime-local" value={editStart} onChange={(event) => setEditStart(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-600" /></label>
              <label className="grid gap-1 text-xs">Bitmə vaxtı<input required type="datetime-local" value={editEnd} onChange={(event) => setEditEnd(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-600" /></label>
              <label className="grid gap-1 text-xs">Qonaq sayı<input required type="number" min={1} max={30} value={editPartySize} onChange={(event) => setEditPartySize(event.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-600" /></label>
              <button type="submit" disabled={editBusy} className="rounded-lg bg-[#142D63] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-3">{editBusy ? "Yenilənir..." : "Dəyişikliyi yadda saxla"}</button>
            </form>}
          </article>
            ))}
          </section>
        ))}
        {!items.length && <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">{busy ? "Yüklənir..." : "Seçilmiş filtrlərə uyğun rezervasiya yoxdur."}</p>}
        {hasMore && <button type="button" disabled={busy} onClick={() => void load(false)} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-50">{busy ? "Yüklənir..." : "Daha çox rezervasiya yüklə"}</button>}
      </div>
    </main>
  );
}
