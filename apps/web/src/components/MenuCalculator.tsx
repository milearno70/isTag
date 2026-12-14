"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Venue } from "@/lib/api/server";
import { auth } from "@/lib/firebase";
import {
  createFirestoreReservation,
  getFirestoreVenueMenu,
  listFirestoreHallBlocks,
} from "@/lib/firestoreRepo";
import { defaultFutureDate, formatMoney, todayInBaku } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { calculateLocalQuote, type Menu, type Quote, type Selection } from "@/lib/quote";
import { useApp } from "./AppProvider";

interface MenuCalculatorProps {
  venue: Venue;
  menu: Menu;
  initialDate?: string;
  initialGuests?: number;
}

type SavedState = Partial<Selection> & { eventDate?: string };
type AvailabilityStatus = "FREE" | "HELD" | "BOOKED" | "BLOCKED";
const MENU_EVENT = "istag-menu-storage";

function subscribeMenuStore(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(MENU_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(MENU_EVENT, cb);
  };
}

function readRawMenuState(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function MenuCalculator({ venue, menu: initialMenu, initialDate, initialGuests }: MenuCalculatorProps) {
  const router = useRouter();
  const { lang, user, openOtpModal, favoriteIds, toggleFavorite, compareIds, toggleCompare } = useApp();
  const storageKey = `istag_menu_${venue.id}`;
  const minDate = todayInBaku();
  const fallbackDate = defaultFutureDate(7);

  const [fsMenu, setFsMenu] = useState<Menu | null>(null);

  useEffect(() => {
    let cancelled = false;
    getFirestoreVenueMenu(venue.id)
      .then((loaded) => {
        if (!cancelled && loaded) setFsMenu(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [venue.id]);

  const menu = fsMenu ?? initialMenu;

  const defaultHall = venue.halls[0];
  const defaultPkg = menu.packages[0];

  const rawSaved = useSyncExternalStore(
    subscribeMenuStore,
    () => readRawMenuState(storageKey),
    () => null,
  );

  const saved: SavedState = useMemo(() => {
    if (!rawSaved) return {};
    try {
      return JSON.parse(rawSaved) as SavedState;
    } catch {
      return {};
    }
  }, [rawSaved]);

  const hallId =
    saved.hallId && venue.halls.some((h) => h.id === saved.hallId)
      ? saved.hallId
      : (defaultHall?.id ?? "");
  const packageId =
    saved.packageId && menu.packages.some((p) => p.id === saved.packageId)
      ? saved.packageId
      : (defaultPkg?.id ?? "");
  const guests =
    typeof saved.guests === "number" && saved.guests >= 1
      ? saved.guests
      : (initialGuests && initialGuests >= 1 ? initialGuests : Math.min(150, defaultHall?.capacity ?? 150));
  const rawSavedDate = typeof saved.eventDate === "string" ? saved.eventDate : undefined;
  const candidateDate = rawSavedDate && rawSavedDate >= minDate ? rawSavedDate : initialDate;
  const eventDate = candidateDate && candidateDate >= minDate ? candidateDate : fallbackDate;
  const swaps = useMemo(() => (Array.isArray(saved.swaps) ? saved.swaps : []), [saved.swaps]);
  const extraDishIds = useMemo(
    () => (Array.isArray(saved.extraDishIds) ? saved.extraDishIds : []),
    [saved.extraDishIds],
  );

  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [serverQuote, setServerQuote] = useState<Quote | null>(null);
  const [quoteStatus, setQuoteStatus] = useState<"idle" | "loading" | "synced" | "error">("idle");
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [dateStatus, setDateStatus] = useState<AvailabilityStatus | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>("");

  const activeHall = useMemo(
    () => venue.halls.find((h) => h.id === hallId) ?? venue.halls[0],
    [venue.halls, hallId],
  );
  const activePkg = useMemo(
    () => menu.packages.find((p) => p.id === packageId) ?? menu.packages[0],
    [menu.packages, packageId],
  );

  const clampedGuests = Math.min(activeHall?.capacity ?? 600, Math.max(1, guests));

  const selection: Selection = useMemo(
    () => ({
      hallId: activeHall?.id ?? "",
      packageId: activePkg?.id ?? "",
      guests: clampedGuests,
      swaps,
      extraDishIds,
    }),
    [activeHall?.id, activePkg?.id, clampedGuests, swaps, extraDishIds],
  );

  useEffect(() => {
    idempotencyKeyRef.current = crypto.randomUUID();
  }, [selection, eventDate]);

  useEffect(() => {
    if (!selection.hallId || !eventDate) return;
    const controller = new AbortController();
    Promise.all([
      fetch(
        `/api/v1/halls/${encodeURIComponent(selection.hallId)}/availability?from=${encodeURIComponent(eventDate)}&to=${encodeURIComponent(eventDate)}`,
        { signal: controller.signal, cache: "no-store" },
      )
        .then((res) => (res.ok ? (res.json() as Promise<{ date: string; status: AvailabilityStatus }[]>) : []))
        .catch(() => []),
      listFirestoreHallBlocks(selection.hallId).catch(() => []),
    ])
      .then(([rows, fsBlocks]) => {
        if (controller.signal.aborted) return;
        const matchedBlock = fsBlocks.find((b) => b.date === eventDate);
        if (matchedBlock) {
          setDateStatus(matchedBlock.kind === "BOOKING" ? "BOOKED" : "BLOCKED");
        } else {
          setDateStatus(rows[0]?.status ?? null);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selection.hallId, eventDate]);

  const updateSaved = useCallback(
    (patch: Partial<SavedState>) => {
      setBookingError(null);
      const next: SavedState = {
        ...selection,
        eventDate,
        ...patch,
      };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        window.dispatchEvent(new Event(MENU_EVENT));
      } catch {}
    },
    [selection, eventDate, storageKey],
  );

  const localQuote = useMemo(() => calculateLocalQuote(menu, selection), [menu, selection]);

  useEffect(() => {
    if (!selection.hallId || !selection.packageId || fsMenu) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setQuoteStatus("loading");
      setQuoteError(null);
      try {
        const res = await fetch("/api/v1/quotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selection),
          signal: controller.signal,
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => null)) as { message?: string } | null;
          setQuoteStatus("error");
          setQuoteError(err?.message ?? "Calculation error");
          return;
        }
        const data = (await res.json()) as Quote;
        setServerQuote(data);
        setQuoteStatus("synced");
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setQuoteStatus("error");
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [selection, fsMenu]);

  const effectiveServerQuote = fsMenu ? null : serverQuote;
  const effectiveQuoteStatus = fsMenu ? "synced" : quoteStatus;
  const effectiveQuoteError = fsMenu ? null : quoteError;
  const displayedQuote = effectiveServerQuote ?? localQuote;
  const serverDiffers =
    Boolean(effectiveServerQuote && localQuote) &&
    (effectiveServerQuote!.perPerson !== localQuote!.perPerson ||
      effectiveServerQuote!.total !== localQuote!.total ||
      effectiveServerQuote!.deposit !== localQuote!.deposit);

  const submitReservation = useCallback(async () => {
    setBookingError(null);
    if (eventDate < minDate) {
      setBookingError(
        pickLang(lang, {
          az: "Keçmiş tarix üçün rezervasiya yaratmaq mümkün deyil.",
          en: "Reservations cannot be created for past dates.",
          ru: "Нельзя создать бронирование на прошедшую дату.",
        }),
      );
      return;
    }

    setBookingBusy(true);
    try {
      const fbUser = auth.currentUser;
      const activeQuote = effectiveServerQuote ?? localQuote;
      if (fbUser && activeQuote) {
        try {
          const created = await createFirestoreReservation({
            ownerId: fbUser.uid,
            venueId: venue.id,
            venueName: venue.name,
            hallId: selection.hallId,
            date: eventDate,
            guests: selection.guests,
            perPerson: activeQuote.perPerson,
            total: activeQuote.total,
            deposit: activeQuote.deposit,
          });
          router.push(`/reservations/${encodeURIComponent(created.id)}`);
          return;
        } catch (err) {
          if (err instanceof Error && err.message === "HALL_DATE_TAKEN") {
            setDateStatus("BOOKED");
            setBookingError(
              pickLang(lang, {
                az: "Seçilən tarix artıq tutulub.",
                en: "This date is already booked or blocked.",
                ru: "Выбранная дата уже занята.",
              }),
            );
            return;
          }
          setBookingError(
            pickLang(lang, {
              az: "Rezervasiya yadda saxlanmadı. Zəhmət olmasa yenidən cəhd edin.",
              en: "Could not save reservation. Please try again.",
              ru: "Не удалось сохранить бронирование.",
            }),
          );
          return;
        }
      }

      const idemKey = idempotencyKeyRef.current || crypto.randomUUID();
      idempotencyKeyRef.current = idemKey;

      const res = await fetch("/api/v1/reservations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify({
          date: eventDate,
          selection,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok || !data.id) {
        setBookingError(data.message ?? "Rezervasiya yaratmaq mümkün olmadı.");
        if (res.status === 409) setDateStatus("BOOKED");
        return;
      }
      router.push(`/reservations/${encodeURIComponent(data.id)}`);
    } finally {
      setBookingBusy(false);
    }
  }, [effectiveServerQuote, eventDate, lang, localQuote, minDate, router, selection, venue.id, venue.name]);

  const handleContinueReservation = () => {
    if (!user) {
      openOtpModal(() => {
        void submitReservation();
      });
      return;
    }
    void submitReservation();
  };

  const handlePackageSwitch = (nextPkgId: string) => {
    updateSaved({ packageId: nextPkgId, swaps: [] });
    setEditingDishId(null);
  };

  const handleSwap = (removeDishId: string, addDishId: string) => {
    const without = swaps.filter((s) => s.removeDishId !== removeDishId);
    const nextSwaps = addDishId ? [...without, { removeDishId, addDishId }] : without;
    updateSaved({ swaps: nextSwaps });
    setEditingDishId(null);
  };

  const toggleExtra = (dishId: string) => {
    const nextExtras = extraDishIds.includes(dishId)
      ? extraDishIds.filter((id) => id !== dishId)
      : [...extraDishIds, dishId];
    updateSaved({ extraDishIds: nextExtras });
  };

  const isFav = favoriteIds.includes(venue.id);
  const isCompared = compareIds.includes(venue.id);

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[1.45fr_0.85fr]">
      {/* Left: Interactive Menu Constructor */}
      <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
              {pickLang(lang, { az: "MENYU KONSTRUKTORU", en: "MENU CONSTRUCTOR", ru: "КОНСТРУКТОР МЕНЮ" })}
            </p>
            <h2 className="mt-0.5 text-xl font-extrabold text-slate-900 dark:text-white">
              {pickLang(lang, {
                az: "Menyunuzu fərdiləşdirin",
                en: "Customize your banquet menu",
                ru: "Настройте банкетное меню",
              })}
            </h2>
          </div>

          {(swaps.length > 0 || extraDishIds.length > 0) && (
            <button
              type="button"
              onClick={() => {
                updateSaved({ swaps: [], extraDishIds: [] });
                setEditingDishId(null);
              }}
              className="text-xs font-semibold text-[#153375] hover:underline dark:text-[#F2B84B]"
            >
              {pickLang(lang, { az: "Menyunu sıfırla", en: "Reset menu", ru: "Сбросить меню" })}
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {menu.packages.map((pkg) => {
            const active = pkg.id === activePkg?.id;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => handlePackageSwitch(pkg.id)}
                className={`rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-[#153375] bg-[#F2F6FF] ring-1 ring-[#153375] dark:border-[#F2B84B] dark:bg-slate-800"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C98620]">
                    {pkg.type === "BIRTHDAY"
                      ? pickLang(lang, { az: "Ad günü / Özəl", en: "Birthday", ru: "День рождения" })
                      : pickLang(lang, { az: "Standart", en: "Standard", ru: "Стандарт" })}
                  </span>
                  <span className="text-sm font-extrabold text-[#153375] dark:text-[#F2B84B]">
                    {formatMoney(pkg.pricePerPerson)}
                  </span>
                </div>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{pkg.name}</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {pkg.dishes.length}{" "}
                  {pickLang(lang, {
                    az: "əsas təam daxildir",
                    en: "signature dishes included",
                    ru: "основных блюд включено",
                  })}
                </p>
              </button>
            );
          })}
        </div>

        {activePkg && (
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {pickLang(lang, {
                az: "Paketə daxil olan yeməklər (dəyişdirilə bilər)",
                en: "Included dishes (swappable)",
                ru: "Блюда в пакете (можно заменить)",
              })}
            </h3>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {activePkg.dishes.map((dish) => {
                const activeSwap = swaps.find((s) => s.removeDishId === dish.id);
                const swappedDish = activeSwap
                  ? menu.extras.find((e) => e.id === activeSwap.addDishId)
                  : null;
                const displayDish = swappedDish ?? dish;
                const delta = swappedDish ? swappedDish.pricePerPerson - dish.pricePerPerson : 0;
                const isEditing = editingDishId === dish.id;

                return (
                  <li key={dish.id} className="p-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold text-[#C98620]">
                          {displayDish.category}
                        </span>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {displayDish.name}
                          {swappedDish && (
                            <span className="ml-2 rounded bg-[#EEF3FC] px-1.5 py-0.5 text-[10px] font-bold text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
                              {pickLang(lang, { az: "Dəyişdirildi", en: "Swapped", ru: "Заменено" })}
                            </span>
                          )}
                        </p>
                        {delta !== 0 && (
                          <p className="text-xs text-slate-500">
                            {delta > 0 ? `+${formatMoney(delta)}` : formatMoney(delta)}{" "}
                            {pickLang(lang, { az: "/ nəfər", en: "/ person", ru: "/ чел." })}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {swappedDish && (
                          <button
                            type="button"
                            onClick={() => handleSwap(dish.id, "")}
                            className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                          >
                            {pickLang(lang, { az: "Əvvəlkinə qaytar", en: "Revert", ru: "Вернуть" })}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingDishId(isEditing ? null : dish.id)}
                          className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-[#153375] hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B] dark:hover:bg-slate-800"
                        >
                          {isEditing
                            ? pickLang(lang, { az: "Bağla", en: "Close", ru: "Закрыть" })
                            : pickLang(lang, { az: "Dəyiş", en: "Swap", ru: "Заменить" })}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-800/70">
                        {menu.extras
                          .filter((ex) => ex.available)
                          .map((ex) => {
                            const diff = ex.pricePerPerson - dish.pricePerPerson;
                            return (
                              <button
                                key={ex.id}
                                type="button"
                                onClick={() => handleSwap(dish.id, ex.id)}
                                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs hover:border-[#153375] dark:border-slate-700 dark:bg-slate-900"
                              >
                                <span className="font-medium text-slate-800 dark:text-slate-100">
                                  {ex.name}
                                </span>
                                <span className="shrink-0 font-bold text-[#153375] dark:text-[#F2B84B]">
                                  {diff >= 0 ? `+${formatMoney(diff)}` : formatMoney(diff)}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {pickLang(lang, {
              az: "Əlavə yeməklər və xidmətlər",
              en: "Extra dishes & add-ons",
              ru: "Дополнительные блюда и опции",
            })}
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {menu.extras
              .filter((ex) => ex.available)
              .map((extra) => {
                const checked = extraDishIds.includes(extra.id);
                return (
                  <label
                    key={extra.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-xs transition ${
                      checked
                        ? "border-[#153375] bg-[#F2F6FF] dark:border-[#F2B84B] dark:bg-slate-800"
                        : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleExtra(extra.id)}
                        className="h-4 w-4 accent-[#153375]"
                      />
                      <span>
                        <span className="block font-semibold text-slate-900 dark:text-white">
                          {extra.name}
                        </span>
                        <span className="text-[11px] text-slate-400">{extra.category}</span>
                      </span>
                    </span>
                    <span className="shrink-0 font-bold text-[#153375] dark:text-[#F2B84B]">
                      +{formatMoney(extra.pricePerPerson)}
                    </span>
                  </label>
                );
              })}
          </div>
        </div>
      </section>

      {/* Right: Sticky Quote Summary & Booking Controls */}
      <aside className="lg:sticky lg:top-28 lg:self-start rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-2xl font-extrabold text-[#153375] dark:text-[#F2B84B]">
              {displayedQuote ? formatMoney(displayedQuote.perPerson) : "—"}
            </span>
            <span className="text-xs text-slate-500">
              {" "}
              {pickLang(lang, { az: "/ nəfər", en: "/ person", ru: "/ чел." })}
            </span>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              effectiveQuoteStatus === "synced"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                : effectiveQuoteStatus === "error"
                  ? "bg-rose-50 text-rose-700"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {effectiveQuoteStatus === "loading"
              ? pickLang(lang, { az: "Hesablanır...", en: "Verifying...", ru: "Расчёт..." })
              : effectiveQuoteStatus === "synced"
                ? pickLang(lang, { az: "Server təsdiqlədi", en: "Server verified", ru: "Подтверждено сервером" })
                : effectiveQuoteStatus === "error"
                  ? pickLang(lang, { az: "Xəta", en: "Error", ru: "Ошибка" })
                  : pickLang(lang, { az: "Anlıq", en: "Instant", ru: "Мгновенно" })}
          </span>
        </div>

        {serverDiffers && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            {pickLang(lang, {
              az: "Server qiyməti yeniləndi — yekun məbləğ serverə əsaslanır.",
              en: "Server quote updated — displaying server-confirmed pricing.",
              ru: "Цена обновлена сервером.",
            })}
          </p>
        )}

        {effectiveQuoteError && (
          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
            {effectiveQuoteError}
          </p>
        )}

        <div className="mt-5 space-y-3">
          {venue.halls.length > 1 && (
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {pickLang(lang, { az: "Zal seçimi", en: "Select hall", ru: "Выбор зала" })}
              <select
                value={activeHall?.id ?? ""}
                onChange={(e) => updateSaved({ hallId: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {venue.halls.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.capacity} {pickLang(lang, { az: "nəfər", en: "guests", ru: "гостей" })})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span className="flex items-center justify-between">
              <span>{pickLang(lang, { az: "Tədbir tarixi", en: "Event date", ru: "Дата события" })}</span>
              {dateStatus && (
                <span
                  className={`text-[11px] font-bold ${
                    dateStatus === "FREE"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : dateStatus === "HELD"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {dateStatus === "FREE"
                    ? pickLang(lang, { az: "● Boşdur", en: "● Available", ru: "● Свободно" })
                    : dateStatus === "HELD"
                      ? pickLang(lang, { az: "● Gözləmədə", en: "● Held", ru: "● Бронь" })
                      : pickLang(lang, { az: "● Tutulub", en: "● Unavailable", ru: "● Занято" })}
                </span>
              )}
            </span>
            <input
              type="date"
              min={minDate}
              value={eventDate}
              onChange={(e) => updateSaved({ eventDate: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {pickLang(lang, {
              az: `Qonaq sayı (maks. ${activeHall?.capacity ?? 600})`,
              en: `Number of guests (up to ${activeHall?.capacity ?? 600})`,
              ru: `Кол-во гостей (макс. ${activeHall?.capacity ?? 600})`,
            })}
            <input
              type="number"
              min={1}
              max={activeHall?.capacity ?? 600}
              value={clampedGuests}
              onChange={(e) => updateSaved({ guests: Math.max(1, Number(e.target.value) || 1) })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        </div>

        {displayedQuote && (
          <dl className="mt-5 space-y-2 rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800/70">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <dt>
                {formatMoney(displayedQuote.perPerson)} × {clampedGuests}{" "}
                {pickLang(lang, { az: "qonaq", en: "guests", ru: "гостей" })}
              </dt>
              <dd className="font-bold text-slate-900 dark:text-white">
                {formatMoney(displayedQuote.total)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-slate-600 dark:border-slate-700 dark:text-slate-300">
              <dt>
                {pickLang(lang, {
                  az: "İlkin beh (20%)",
                  en: "Deposit required (20%)",
                  ru: "Депозит (20%)",
                })}
              </dt>
              <dd className="font-extrabold text-[#153375] dark:text-[#F2B84B]">
                {formatMoney(displayedQuote.deposit)}
              </dd>
            </div>
          </dl>
        )}

        {bookingError && (
          <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
            {bookingError}
          </p>
        )}

        <button
          type="button"
          disabled={bookingBusy || dateStatus === "BOOKED" || dateStatus === "BLOCKED" || dateStatus === "HELD"}
          onClick={handleContinueReservation}
          className="mt-4 w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white transition hover:bg-[#0E265A] disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
        >
          {bookingBusy
            ? pickLang(lang, { az: "Hold yaradılır...", en: "Creating hold...", ru: "Создаём бронь..." })
            : pickLang(lang, {
                az: "Rezervasiya et (15 dəq hold)",
                en: "Reserve with 15-min hold",
                ru: "Забронировать (холд 15 мин)",
              })}
        </button>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => toggleCompare(venue.id)}
            className={`rounded-xl border py-2 text-xs font-semibold transition ${
              isCompared
                ? "border-[#153375] bg-[#EEF3FC] text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]"
                : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            }`}
          >
            {isCompared
              ? pickLang(lang, { az: "✓ Müqayisədə", en: "✓ In Compare", ru: "✓ В сравнении" })
              : pickLang(lang, { az: "+ Müqayisə", en: "+ Compare", ru: "+ Сравнить" })}
          </button>

          <button
            type="button"
            onClick={() => toggleFavorite(venue.id)}
            className={`rounded-xl border py-2 text-xs font-semibold transition ${
              isFav
                ? "border-rose-200 bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300"
                : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            }`}
          >
            {isFav
              ? pickLang(lang, { az: "♥ Seçilmiş", en: "♥ Saved", ru: "♥ В избранном" })
              : pickLang(lang, { az: "♡ Yadda saxla", en: "♡ Save", ru: "♡ Сохранить" })}
          </button>
        </div>
      </aside>
    </div>
  );
}
