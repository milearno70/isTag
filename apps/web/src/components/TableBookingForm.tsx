"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { localDateTimeToUtc } from "@/lib/openingHours";

type CreatedReservation = {
  id: string;
  bookingCode: string;
  status: string;
  qrToken?: string;
  qrTokenRequired?: boolean;
  table?: { name: string };
  venue?: { name: string };
};

function bakuToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

export function TableBookingForm({ venueId, venueName }: { venueId: string; venueName: string }) {
  const { user, firebaseUser, openOtpModal } = useApp();
  const [date, setDate] = useState(bakuToday());
  const [venueTimeZone, setVenueTimeZone] = useState("Asia/Baku");
  const [time, setTime] = useState("");
  const [waitlistTime, setWaitlistTime] = useState("19:00");
  const [waitlistMessage, setWaitlistMessage] = useState("");
  const [slots, setSlots] = useState<Array<{ time: string; startsAt: string; availableTables: number; available: boolean }>>([]);
  const [reservationPolicy, setReservationPolicy] = useState({
    minimumDurationMinutes: 60,
    maximumDurationMinutes: 240,
    defaultDurationMinutes: 120,
    noShowGraceMinutes: 15,
    customerCancellationCutoffMinutes: 60,
    turnoverBufferMinutes: 0,
  });
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [duration, setDuration] = useState("");
  const [partySize, setPartySize] = useState("2");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reservation, setReservation] = useState<CreatedReservation | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setAvailabilityBusy(true);
      setAvailabilityError("");
      const params = new URLSearchParams({ date, partySize });
      if (duration) params.set("durationMinutes", duration);
      try {
        const response = await fetch(`/api/v1/venues/${encodeURIComponent(venueId)}/table-availability?${params.toString()}`, { cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok) {
          if (data?.code === "DURATION_POLICY_VIOLATION" && Number.isInteger(data?.policy?.defaultDurationMinutes)) {
            setSlots([]);
            setTime("");
            setReservationPolicy(data.policy);
            setDuration(String(data.policy.defaultDurationMinutes));
            return;
          }
          throw new Error(data?.message || "Masa mövcudluğunu yoxlamaq mümkün olmadı.");
        }
        const nextSlots = Array.isArray(data?.slots) ? data.slots : [];
        if (data?.policy && typeof data.policy === "object") setReservationPolicy(data.policy);
        if (typeof data?.timeZone === "string") setVenueTimeZone(data.timeZone);
        if (!duration && Number.isInteger(data?.durationMinutes)) setDuration(String(data.durationMinutes));
        setSlots(nextSlots);
        setTime((current) => nextSlots.some((slot: { time: string; available: boolean }) => slot.time === current && slot.available)
          ? current
          : nextSlots.find((slot: { available: boolean }) => slot.available)?.time ?? "");
      } catch (err) {
        if (!cancelled) {
          setSlots([]);
          setTime("");
          setAvailabilityError(err instanceof Error ? err.message : "Mövcudluq yoxlanılmadı.");
        }
      } finally {
        if (!cancelled) setAvailabilityBusy(false);
      }
    });
    return () => { cancelled = true; };
  }, [venueId, date, partySize, duration]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      openOtpModal();
      return;
    }
    setBusy(true);
    setError("");
    setReservation(null);
    try {
      const selectedSlot = slots.find((slot) => slot.time === time && slot.available);
      if (!selectedSlot) throw new Error("Seçilmiş vaxt artıq boş deyil. Başqa vaxt seçin.");
      const start = new Date(selectedSlot.startsAt);
      const end = new Date(start.getTime() + Number(duration) * 60_000);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      };
      if (firebaseUser) {
        const token = await firebaseUser.getIdToken().catch(() => "");
        if (token) headers.Authorization = "Bearer " + token;
      }
      const response = await fetch("/api/v1/table-reservations", {
        method: "POST",
        headers,
        body: JSON.stringify({
          venueId,
          date,
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          partySize: Number(partySize),
          customerNote: note.trim() || undefined,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.message || "Rezervasiya yaratmaq mümkün olmadı.");
      let created = payload as CreatedReservation;
      if (!created.qrToken && created.id) {
        const qrResponse = await fetch(`/api/v1/table-reservations/${encodeURIComponent(created.id)}/qr-token`, {
          method: "POST",
          headers: firebaseUser ? { Authorization: "Bearer " + await firebaseUser.getIdToken() } : {},
        });
        const qrPayload = await qrResponse.json().catch(() => null);
        if (qrResponse.ok && typeof qrPayload?.qrToken === "string") created = { ...created, qrToken: qrPayload.qrToken };
      }
      setReservation(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gözlənilməyən xəta baş verdi.");
    } finally {
      setBusy(false);
    }
  }

  async function joinWaitlist() {
    if (!user) { openOtpModal(); return; }
    setWaitlistMessage("");
    try {
      const start = localDateTimeToUtc(date, waitlistTime, venueTimeZone);
      if (!start) throw new Error("Gözləmə vaxtı bu saat qurşağında mövcud deyil.");
      const end = new Date(start.getTime() + Number(duration) * 60_000);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (firebaseUser) {
        const token = await firebaseUser.getIdToken().catch(() => "");
        if (token) headers.Authorization = "Bearer " + token;
      }
      const response = await fetch("/api/v1/waitlist", {
        method: "POST",
        headers,
        body: JSON.stringify({ venueId, date, startsAt: start.toISOString(), endsAt: end.toISOString(), partySize: Number(partySize) }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "Gözləmə siyahısına qoşulmaq mümkün olmadı.");
      setWaitlistMessage("Gözləmə siyahısına əlavə olundunuz. Masa boşaldıqda sizə bildiriş göndəriləcək.");
    } catch (err) {
      setWaitlistMessage(err instanceof Error ? err.message : "Xəta baş verdi.");
    }
  }

  return (
    <section className="mx-auto w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">IS-TAG TABLE BOOKING</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">Masa rezervasiyası</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{venueName} restoranında tarix və vaxt seçin. Sistem uyğun boş masanı təyin edəcək.</p>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Müştəri ləğvi rezervasiyaya ən azı {reservationPolicy.customerCancellationCutoffMinutes} dəqiqə qalmış mümkündür. Gəlmədikdə no-show statusu başlanğıcdan {reservationPolicy.noShowGraceMinutes} dəqiqə sonra tətbiq oluna bilər.
          {reservationPolicy.turnoverBufferMinutes > 0 && `Masa növbəti qonaq üçün ${reservationPolicy.turnoverBufferMinutes} dəqiqə hazırlanır.`}
        </p>
      </div>

      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          Tarix
          <input required type="date" min={bakuToday()} value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          Başlama vaxtı
          <select required value={time} disabled={availabilityBusy || !slots.some((slot) => slot.available)} onChange={(e) => setTime(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
            <option value="">{availabilityBusy ? "Vaxtlar yoxlanılır..." : "Boş vaxt seçin"}</option>
            {slots.filter((slot) => slot.available).map((slot) => <option key={slot.time} value={slot.time}>{slot.time} · {slot.availableTables} boş masa</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          Müddət
          <select value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
            {Array.from(
              { length: Math.floor((reservationPolicy.maximumDurationMinutes - reservationPolicy.minimumDurationMinutes) / 30) + 1 },
              (_, index) => reservationPolicy.minimumDurationMinutes + index * 30,
            ).map((minutes) => (
              <option key={minutes} value={String(minutes)}>
                {Math.floor(minutes / 60)} saat{minutes % 60 ? ` ${minutes % 60} dəqiqə` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          Qonaq sayı
          <select value={partySize} onChange={(e) => setPartySize(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} nəfər</option>)}
          </select>
        </label>
        {availabilityError && <p role="alert" className="sm:col-span-2 text-xs text-rose-600">{availabilityError}</p>}
        {!availabilityBusy && !availabilityError && slots.length === 0 && <p className="sm:col-span-2 text-xs text-amber-700 dark:text-amber-300">Bu tarix və qonaq sayı üçün boş vaxt yoxdur.</p>}
        <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">
          Əlavə qeyd (istəyə bağlı)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} placeholder="Məsələn: pəncərə kənarında masa..." className="resize-y rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" />
        </label>
        {error && <p role="alert" className="sm:col-span-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
        <button disabled={busy || availabilityBusy || !time || !slots.some((slot) => slot.time === time && slot.available)} type="submit" className="sm:col-span-2 rounded-xl bg-[#142D63] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1B3D82] disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? "Yoxlanılır..." : user ? "Masa rezerv et" : "Daxil ol və rezerv et"}
        </button>
      </form>

      <div className="mt-5 rounded-2xl border border-dashed border-slate-300 p-4 dark:border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-bold text-slate-800 dark:text-slate-100">Uyğun masa tapılmadı?</p><p className="mt-1 text-xs text-slate-500">İstədiyiniz vaxt üçün gözləmə siyahısına qoşulun.</p></div>
          <div className="flex items-center gap-2">
            <input type="time" value={waitlistTime} onChange={(e) => setWaitlistTime(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-sm dark:border-slate-700" />
            <button type="button" onClick={() => void joinWaitlist()} disabled={!duration || !date}
              className="rounded-lg border border-[#142D63] px-3 py-2 text-xs font-semibold text-[#142D63] transition hover:bg-[#142D63] hover:text-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-500 dark:text-white dark:hover:bg-slate-800">Gözləmə siyahısına qoşul</button>
          </div>
        </div>
        {waitlistMessage && <p role="status" aria-live="polite" className="mt-3 text-xs text-slate-600 dark:text-slate-300">{waitlistMessage}</p>}
      </div>

      {reservation && (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900 dark:bg-emerald-950/30">
          <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">Rezervasiya təsdiqləndi</p>
          <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-300">Bron kodu: <strong>{reservation.bookingCode}</strong></p>
          {reservation.qrToken ? (
            <div className="mt-3 rounded-xl bg-white p-3 dark:bg-slate-900">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Check-in üçün birdəfəlik QR token</p>
              <code className="mt-2 block break-all text-xs text-slate-600 dark:text-slate-300">{reservation.qrToken}</code>
              <button type="button" onClick={() => void navigator.clipboard.writeText(reservation.qrToken!)} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">Tokeni kopyala</button>
              <p className="mt-2 text-xs text-slate-500">Token yalnız hash şəklində serverdə saxlanılır. Vizual QR kod generasiyası ayrıca inteqrasiya tələb edir.</p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Rezervasiya yaradıldı, lakin QR tokenini almaq mümkün olmadı. Rezervasiya kodunu saxlayın.</p>
          )}
        </div>
      )}
    </section>
  );
}
