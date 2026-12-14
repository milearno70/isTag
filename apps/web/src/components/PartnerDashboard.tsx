"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { components } from "@/lib/api/schema";
import { auth } from "@/lib/firebase";
import {
  createFirestoreHallBlock,
  deleteFirestoreHallBlock,
  getFirestoreVenueMenu,
  listAllFirestoreReservations,
  listFirestoreHallBlocks,
  saveFirestoreVenueMenu,
} from "@/lib/firestoreRepo";
import { formatMoney } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { getMockVenueById, getMockVenueMenu, venues as CATALOG_VENUES } from "@/lib/mockData";
import { useApp } from "./AppProvider";

type Venue = components["schemas"]["Venue"];
type Availability = components["schemas"]["Availability"];
type Menu = components["schemas"]["Menu"];
type Dish = components["schemas"]["Dish"];
type MenuPackage = components["schemas"]["MenuPackage"];
type Reservation = components["schemas"]["Reservation"];

const STATUS_BADGE: Record<Reservation["status"], string> = {
  HELD: "bg-amber-50 text-amber-800 border-amber-200",
  CONFIRMED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  COMPLETED: "bg-slate-100 text-slate-700 border-slate-200",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
  EXPIRED: "bg-slate-100 text-slate-500 border-slate-200",
};

function formatMonthRange(year: number, monthIndex: number) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const last = new Date(Date.UTC(year, monthIndex + 1, 0));
  return {
    from: first.toISOString().slice(0, 10),
    to: last.toISOString().slice(0, 10),
    daysInMonth: last.getUTCDate(),
    leadingEmpty: (first.getUTCDay() + 6) % 7, // Monday-first
  };
}

export function PartnerDashboard() {
  const { lang, user, authChecked, openOtpModal, logout, notify } = useApp();

  const [tab, setTab] = useState<"calendar" | "menu" | "orders">("calendar");
  const [venues, setVenues] = useState<Venue[]>([]);
  const [venuesLoadedFor, setVenuesLoadedFor] = useState<string>("");
  const [selectedVenueId, setSelectedVenueId] = useState<string>("");
  const [selectedHallId, setSelectedHallId] = useState<string>("");

  // Calendar state
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11); // December 2026
  const [availability, setAvailability] = useState<Availability[]>([]);
  const [blockIdMap, setBlockIdMap] = useState<Record<string, string>>({});
  const [calTick, setCalTick] = useState(0);
  const [calBusyDate, setCalBusyDate] = useState<string | null>(null);
  const [unblockConfirm, setUnblockConfirm] = useState<{ date: string; hallId: string } | null>(null);

  // Menu editor state
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuTick, setMenuTick] = useState(0);
  const [menuBusy, setMenuBusy] = useState(false);

  // New / Edit Dish
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [dishName, setDishName] = useState("");
  const [dishCategory, setDishCategory] = useState("İsti yemək");
  const [dishPriceAzn, setDishPriceAzn] = useState("15");
  const [dishAvailable, setDishAvailable] = useState(true);

  // New / Edit Package
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState("");
  const [pkgType, setPkgType] = useState<"STANDARD" | "BIRTHDAY">("BIRTHDAY");
  const [pkgPriceAzn, setPkgPriceAzn] = useState("70");
  const [pkgDishIds, setPkgDishIds] = useState<string[]>([]);

  // Orders state
  const [orders, setOrders] = useState<Reservation[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const ordersPageSize = 8;

  const { firebaseUser } = useApp();
  const isPartner = user?.role === "PARTNER";

  useEffect(() => {
    if (!authChecked || !isPartner || !user) return;
    let cancelled = false;
    fetch("/api/v1/partner/venues", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Venue[]>) : []))
      .then((list) => {
        if (cancelled) return;
        const effectiveList =
          list.length > 0
            ? list
            : firebaseUser ?? auth.currentUser
              ? CATALOG_VENUES.map((v) => getMockVenueById(v.id)).filter((v): v is Venue => v !== null)
              : [];
        setVenues(effectiveList);
        setVenuesLoadedFor(user.id);
        if (effectiveList.length > 0) {
          setSelectedVenueId((prev) =>
            effectiveList.some((v) => v.id === prev) ? prev : effectiveList[0].id,
          );
          setSelectedHallId((prev) => {
            const firstHall = effectiveList[0].halls[0]?.id ?? "";
            const hasPrev = effectiveList.some((v) => v.halls.some((h) => h.id === prev));
            return hasPrev ? prev : firstHall;
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          const fallback =
            firebaseUser ?? auth.currentUser
              ? CATALOG_VENUES.map((v) => getMockVenueById(v.id)).filter((v): v is Venue => v !== null)
              : [];
          setVenues(fallback);
          setVenuesLoadedFor(user.id);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, isPartner, user]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) ?? venues[0] ?? null,
    [venues, selectedVenueId],
  );

  const activeHallId = useMemo(() => {
    if (!activeVenue) return "";
    if (activeVenue.halls.some((h) => h.id === selectedHallId)) return selectedHallId;
    return activeVenue.halls[0]?.id ?? "";
  }, [activeVenue, selectedHallId]);

  const { from, to, daysInMonth, leadingEmpty } = useMemo(
    () => formatMonthRange(calYear, calMonth),
    [calYear, calMonth],
  );

  // Fetch calendar (API + Firestore hallBlocks)
  useEffect(() => {
    if (!isPartner || !activeHallId) return;
    let cancelled = false;
    Promise.all([
      fetch(
        `/api/v1/partner/halls/${encodeURIComponent(activeHallId)}/calendar?from=${from}&to=${to}`,
        { cache: "no-store" },
      )
        .then((res) => (res.ok ? (res.json() as Promise<Availability[]>) : []))
        .catch(() => [] as Availability[]),
      listFirestoreHallBlocks(activeHallId).catch(() => []),
    ])
      .then(([data, fsBlocks]) => {
        if (cancelled) return;
        const baseRows: Availability[] =
          data.length > 0
            ? data
            : Array.from({ length: daysInMonth }, (_, idx) => ({
                date: `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(idx + 1).padStart(2, "0")}`,
                status: "FREE" as const,
              }));
        const fsByDate = new Map(fsBlocks.map((b) => [b.date, b]));
        const merged = baseRows.map((row) => {
          const fsBlock = fsByDate.get(row.date);
          if (!fsBlock) return row;
          return {
            date: row.date,
            status: (fsBlock.kind === "BOOKING" ? "BOOKED" : "BLOCKED") as Availability["status"],
          };
        });
        setAvailability(merged);
      })
      .catch(() => {
        if (!cancelled) setAvailability([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isPartner, activeHallId, from, to, daysInMonth, calYear, calMonth, calTick]);

  // Fetch menu (Firestore override -> Partner API -> Mock catalog fallback)
  useEffect(() => {
    if (!isPartner || !activeVenue) return;
    let cancelled = false;
    Promise.all([
      getFirestoreVenueMenu(activeVenue.id).catch(() => null),
      fetch(`/api/v1/partner/venues/${encodeURIComponent(activeVenue.id)}/menu`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? (res.json() as Promise<Menu>) : null))
        .catch(() => null),
    ])
      .then(([fsMenu, apiMenu]) => {
        if (!cancelled) {
          setMenu(fsMenu ?? apiMenu ?? getMockVenueMenu(activeVenue.id));
        }
      })
      .catch(() => {
        if (!cancelled) setMenu(getMockVenueMenu(activeVenue.id));
      });
    return () => {
      cancelled = true;
    };
  }, [isPartner, activeVenue, menuTick]);

  // Fetch orders (API + Firestore reservations)
  useEffect(() => {
    if (!isPartner) return;
    let cancelled = false;
    const fbUser = firebaseUser ?? auth.currentUser;
    Promise.all([
      fetch(`/api/v1/partner/orders?page=1&pageSize=50`, {
        cache: "no-store",
      })
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{ items: Reservation[]; total: number }>)
            : { items: [], total: 0 },
        )
        .catch(() => ({ items: [] as Reservation[], total: 0 })),
      fbUser ? listAllFirestoreReservations().catch(() => [] as Reservation[]) : Promise.resolve([] as Reservation[]),
    ])
      .then(([apiData, fsReservations]) => {
        if (cancelled) return;
        const venueIdSet = new Set(venues.map((v) => v.id));
        const filteredFs =
          venueIdSet.size > 0
            ? fsReservations.filter((r) => venueIdSet.has(r.venueId))
            : fsReservations;
        const fsIds = new Set(filteredFs.map((r) => r.id));
        const combined = [
          ...filteredFs,
          ...(apiData.items ?? []).filter((r) => !fsIds.has(r.id)),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        const start = (ordersPage - 1) * ordersPageSize;
        setOrders(combined.slice(start, start + ordersPageSize));
        setOrdersTotal(combined.length);
      })
      .catch(() => {
        if (!cancelled) {
          setOrders([]);
          setOrdersTotal(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, isPartner, ordersPage, calTick, venues]);

  const handleVenueChange = (venueId: string) => {
    setSelectedVenueId(venueId);
    const found = venues.find((v) => v.id === venueId);
    setSelectedHallId(found?.halls[0]?.id ?? "");
    setEditingDishId(null);
    setEditingPkgId(null);
  };

  const handleBlockDate = useCallback(
    async (date: string) => {
      if (!activeHallId || !activeVenue) return;
      setCalBusyDate(date);
      try {
        const fbUser = firebaseUser ?? auth.currentUser;
        const res = await fetch(`/api/v1/partner/halls/${encodeURIComponent(activeHallId)}/blocks`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date }),
        }).catch(() => null);
        const data = res ? ((await res.json().catch(() => ({}))) as { id?: string; message?: string }) : {};
        let fsSaved = false;
        if (fbUser) {
          await createFirestoreHallBlock({
            ownerId: fbUser.uid,
            venueId: activeVenue.id,
            hallId: activeHallId,
            date,
            kind: "PARTNER_BLOCK",
          })
            .then(() => {
              fsSaved = true;
            })
            .catch(() => {});
        }
        if ((!res || !res.ok || !data.id) && !fsSaved) {
          notify(data.message ?? "Tarixi bloklamaq mümkün olmadı.");
          return;
        }
        setBlockIdMap((prev) => ({
          ...prev,
          [`${activeHallId}:${date}`]: data.id ?? `${activeHallId}__${date}`,
        }));
        setCalTick((t) => t + 1);
        notify(lang === "az" ? `${date} oflayn dolu kimi bloklandı` : `${date} blocked offline`);
      } finally {
        setCalBusyDate(null);
      }
    },
    [activeHallId, activeVenue, firebaseUser, lang, notify],
  );

  const handleConfirmUnblock = useCallback(async () => {
    if (!unblockConfirm) return;
    const { date, hallId } = unblockConfirm;
    const key = `${hallId}:${date}`;
    const blockId = blockIdMap[key] ?? `${hallId}__${date}`;
    setCalBusyDate(date);
    setUnblockConfirm(null);
    try {
      const fbUser = firebaseUser ?? auth.currentUser;
      const res = await fetch(`/api/v1/partner/blocks/${encodeURIComponent(blockId)}`, {
        method: "DELETE",
      }).catch(() => null);
      let fsDeleted = false;
      if (fbUser) {
        await deleteFirestoreHallBlock(hallId, date)
          .then(() => {
            fsDeleted = true;
          })
          .catch(() => {});
      }
      if ((!res || !res.ok) && !fsDeleted) {
        const err = res ? ((await res.json().catch(() => ({}))) as { message?: string }) : {};
        notify(err.message ?? "Bloku ləğv etmək mümkün olmadı.");
        return;
      }
      setBlockIdMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setCalTick((t) => t + 1);
      notify(lang === "az" ? `${date} tarixində blok ləğv edildi` : `Block removed for ${date}`);
    } finally {
      setCalBusyDate(null);
    }
  }, [blockIdMap, firebaseUser, lang, notify, unblockConfirm]);

  const allVenueDishes = useMemo(() => {
    if (!menu) return [];
    const seen = new Map<string, Dish>();
    for (const p of menu.packages) {
      for (const d of p.dishes) seen.set(d.id, d);
    }
    for (const d of menu.extras) seen.set(d.id, d);
    return Array.from(seen.values());
  }, [menu]);

  const resetDishForm = () => {
    setEditingDishId(null);
    setDishName("");
    setDishCategory("İsti yemək");
    setDishPriceAzn("15");
    setDishAvailable(true);
  };

  const startEditDish = (d: Dish) => {
    setEditingDishId(d.id);
    setDishName(d.name);
    setDishCategory(d.category);
    setDishPriceAzn(String(Math.round(d.pricePerPerson / 100)));
    setDishAvailable(d.available);
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVenue || !menu) return;
    const pricePerPerson = Math.max(0, Math.round(Number(dishPriceAzn) * 100));
    setMenuBusy(true);
    try {
      const fbUser = firebaseUser ?? auth.currentUser;
      const targetId = editingDishId ?? `dish_${crypto.randomUUID().slice(0, 8)}`;
      const savedDish: Dish = {
        id: targetId,
        name: dishName.trim(),
        category: dishCategory.trim(),
        pricePerPerson,
        available: dishAvailable,
      };
      const nextMenu: Menu = editingDishId
        ? {
            packages: menu.packages.map((p) => ({
              ...p,
              dishes: p.dishes.map((d) => (d.id === targetId ? savedDish : d)),
            })),
            extras: menu.extras.map((d) => (d.id === targetId ? savedDish : d)),
          }
        : {
            packages: menu.packages,
            extras: [...menu.extras, savedDish],
          };

      const url = editingDishId
        ? `/api/v1/partner/dishes/${encodeURIComponent(editingDishId)}`
        : `/api/v1/partner/venues/${encodeURIComponent(activeVenue.id)}/dishes`;
      const res = await fetch(url, {
        method: editingDishId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: savedDish.name,
          category: savedDish.category,
          pricePerPerson,
          available: dishAvailable,
        }),
      }).catch(() => null);

      let fsSaved = false;
      if (fbUser) {
        await saveFirestoreVenueMenu(activeVenue.id, fbUser.uid, nextMenu)
          .then(() => {
            fsSaved = true;
          })
          .catch(() => {});
      }

      if ((!res || !res.ok) && !fsSaved) {
        const data = res ? ((await res.json().catch(() => ({}))) as { message?: string }) : {};
        notify(data.message ?? "Yemək yadda saxlanmadı.");
        return;
      }

      setMenu(nextMenu);
      resetDishForm();
      setMenuTick((t) => t + 1);
      notify(editingDishId ? "Yemək yeniləndi" : "Yeni yemək əlavə edildi");
    } finally {
      setMenuBusy(false);
    }
  };

  const handleToggleDishAvailability = async (d: Dish) => {
    if (!activeVenue || !menu) return;
    setMenuBusy(true);
    try {
      const fbUser = firebaseUser ?? auth.currentUser;
      const toggled: Dish = { ...d, available: !d.available };
      const nextMenu: Menu = {
        packages: menu.packages.map((p) => ({
          ...p,
          dishes: p.dishes.map((item) => (item.id === d.id ? toggled : item)),
        })),
        extras: menu.extras.map((item) => (item.id === d.id ? toggled : item)),
      };

      const res = await fetch(`/api/v1/partner/dishes/${encodeURIComponent(d.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: d.name,
          category: d.category,
          pricePerPerson: d.pricePerPerson,
          available: !d.available,
        }),
      }).catch(() => null);

      let fsSaved = false;
      if (fbUser) {
        await saveFirestoreVenueMenu(activeVenue.id, fbUser.uid, nextMenu)
          .then(() => {
            fsSaved = true;
          })
          .catch(() => {});
      }

      if (res?.ok || fsSaved) {
        setMenu(nextMenu);
        setMenuTick((t) => t + 1);
        notify(!d.available ? "Yemək aktivləşdirildi" : "Yemək müvəqqəti deaktiv edildi");
      }
    } finally {
      setMenuBusy(false);
    }
  };

  const resetPkgForm = () => {
    setEditingPkgId(null);
    setPkgName("");
    setPkgType("BIRTHDAY");
    setPkgPriceAzn("70");
    setPkgDishIds([]);
  };

  const startEditPkg = (p: MenuPackage) => {
    setEditingPkgId(p.id);
    setPkgName(p.name);
    setPkgType(p.type);
    setPkgPriceAzn(String(Math.round(p.pricePerPerson / 100)));
    setPkgDishIds(p.dishes.map((d) => d.id));
  };

  const handleSavePkg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVenue || !menu) return;
    const pricePerPerson = Math.max(0, Math.round(Number(pkgPriceAzn) * 100));
    setMenuBusy(true);
    try {
      const fbUser = firebaseUser ?? auth.currentUser;
      const targetPkgId = editingPkgId ?? `pkg_${crypto.randomUUID().slice(0, 8)}`;
      const selectedDishes = allVenueDishes.filter((d) => pkgDishIds.includes(d.id));
      const savedPkg: MenuPackage = {
        id: targetPkgId,
        name: pkgName.trim(),
        type: pkgType,
        pricePerPerson,
        dishes: selectedDishes,
      };
      const nextMenu: Menu = editingPkgId
        ? {
            ...menu,
            packages: menu.packages.map((p) => (p.id === targetPkgId ? savedPkg : p)),
          }
        : {
            ...menu,
            packages: [...menu.packages, savedPkg],
          };

      const url = editingPkgId
        ? `/api/v1/partner/packages/${encodeURIComponent(editingPkgId)}`
        : `/api/v1/partner/venues/${encodeURIComponent(activeVenue.id)}/packages`;
      const res = await fetch(url, {
        method: editingPkgId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: savedPkg.name,
          type: pkgType,
          pricePerPerson,
          dishIds: pkgDishIds,
        }),
      }).catch(() => null);

      let fsSaved = false;
      if (fbUser) {
        await saveFirestoreVenueMenu(activeVenue.id, fbUser.uid, nextMenu)
          .then(() => {
            fsSaved = true;
          })
          .catch(() => {});
      }

      if ((!res || !res.ok) && !fsSaved) {
        const data = res ? ((await res.json().catch(() => ({}))) as { message?: string }) : {};
        notify(data.message ?? "Paket yadda saxlanmadı.");
        return;
      }

      setMenu(nextMenu);
      resetPkgForm();
      setMenuTick((t) => t + 1);
      notify(editingPkgId ? "Menyu paketi yeniləndi" : "Yeni menyu paketi yaradıldı");
    } finally {
      setMenuBusy(false);
    }
  };

  const togglePkgDish = (dishId: string) => {
    setPkgDishIds((prev) =>
      prev.includes(dishId) ? prev.filter((id) => id !== dishId) : [...prev, dishId],
    );
  };

  const stepMonth = (delta: number) => {
    const next = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(next.getUTCFullYear());
    setCalMonth(next.getUTCMonth());
  };

  const monthLabel = useMemo(() => {
    const d = new Date(Date.UTC(calYear, calMonth, 1));
    return d.toLocaleDateString(lang === "az" ? "az-AZ" : lang === "ru" ? "ru-RU" : "en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }, [calYear, calMonth, lang]);

  if (!authChecked) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">
        {pickLang(lang, { az: "Sessiya yoxlanılır...", en: "Checking session...", ru: "Проверка сессии..." })}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, { az: "B2B PARTNYOR PORTALI", en: "B2B PARTNER PORTAL", ru: "B2B ПОРТАЛ ПАРТНЁРА" })}
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {pickLang(lang, {
              az: "Partnyor girişi tələb olunur",
              en: "Partner sign-in required",
              ru: "Требуется вход партнёра",
            })}
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {pickLang(lang, {
              az: "Təqvim, menyu redaktoru və sifarişlər üçün PARTNER hesabı ilə SMS OTP girişi edin.",
              en: "Sign in via SMS OTP with a PARTNER account to manage calendars, menus, and orders.",
              ru: "Войдите по SMS OTP с аккаунтом PARTNER для управления календарём, меню и заказами.",
            })}
          </p>
          <p className="mt-3 rounded-xl bg-[#EEF3FC] px-3 py-2 text-xs font-medium text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
            Demo Partnyor: <strong>+994502223344</strong> · OTP: <strong>123456</strong>
          </p>
          <button
            type="button"
            onClick={() => openOtpModal()}
            className="mt-5 w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, { az: "SMS OTP ilə daxil ol", en: "Sign in with SMS OTP", ru: "Войти по SMS OTP" })}
          </button>
        </div>
      </div>
    );
  }

  if (!isPartner) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs dark:border-rose-900/60 dark:bg-slate-900">
          <span className="inline-block rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
            403 · FORBIDDEN
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Yalnız Partnyorlar üçün", en: "Partner access only", ru: "Только для партнёров" })}
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {pickLang(lang, {
              az: `Hazırkı hesab (${user.phone}) "${user.role}" rolundadır. B2B panelə yalnız PARTNER hesabı daxil ola bilər.`,
              en: `Your current account (${user.phone}) has role "${user.role}". Only PARTNER accounts can access this panel.`,
              ru: `Текущий аккаунт (${user.phone}) имеет роль "${user.role}". Доступ открыт только для PARTNER.`,
            })}
          </p>
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Demo Partnyor: <strong>+994502223344</strong> (OTP: 123456)
          </p>
          <button
            type="button"
            onClick={async () => {
              await logout();
              openOtpModal();
            }}
            className="mt-5 w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, {
              az: "Çıxış et və Partnyor kimi daxil ol",
              en: "Sign out & switch to Partner",
              ru: "Выйти и войти как партнёр",
            })}
          </button>
        </div>
      </div>
    );
  }

  const loadingVenues = venuesLoadedFor !== user.id;
  const totalPages = Math.max(1, Math.ceil(ordersTotal / ordersPageSize));
  const availabilityByDate = new Map(availability.map((a) => [a.date, a.status]));

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end dark:border-slate-800">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, { az: "B2B PARTNYOR PANELİ", en: "B2B PARTNER PANEL", ru: "B2B ПАНЕЛЬ ПАРТНЁРА" })}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {activeVenue ? activeVenue.name : pickLang(lang, { az: "Məkan İdarəetməsi", en: "Venue Operations", ru: "Управление площадкой" })}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {venues.length > 1 && (
            <select
              aria-label="Məkan seçimi"
              value={activeVenue?.id ?? ""}
              onChange={(e) => handleVenueChange(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.district})
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                ["calendar", pickLang(lang, { az: "Canlı Təqvim", en: "Live Calendar", ru: "Календарь" })],
                ["menu", pickLang(lang, { az: "Menyu & Setlər", en: "Menu & Sets", ru: "Меню и сеты" })],
                ["orders", pickLang(lang, { az: `Sifarişlər (${ordersTotal})`, en: `Orders (${ordersTotal})`, ru: `Заказы (${ordersTotal})` })],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  tab === key
                    ? "bg-[#153375] text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {loadingVenues ? (
        <p className="mt-8 text-sm text-slate-500">Məkanlar yüklənir...</p>
      ) : !activeVenue ? (
        <p className="mt-8 text-sm text-slate-500">Bu partnyora bağlı məkan tapılmadı.</p>
      ) : tab === "calendar" ? (
        <section className="mt-6 space-y-5">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2">
              {activeVenue.halls.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSelectedHallId(h.id)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    activeHallId === h.id
                      ? "border-[#153375] bg-[#EEF3FC] text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {h.name} · {h.capacity} nəfər
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 dark:border-slate-700"
              >
                ←
              </button>
              <span className="min-w-36 text-center text-sm font-bold capitalize text-slate-900 dark:text-white">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 dark:border-slate-700"
              >
                →
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <p>
                {lang === "az"
                  ? "Boş günə 1 kliklə 'Oflayn Dolu' bloku qoyun. Bloklanmış günə kliklədikdə təsdiq pəncərəsi açılır."
                  : "Click any free date to block offline in 1 click. Click a blocked date to unblock with confirmation."}
              </p>
              <div className="flex flex-wrap items-center gap-3 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Boş
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Oflayn Dolu
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#153375]" /> Hold / Bron
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {["B.e", "Ç.a", "Ç", "C.a", "C", "Ş", "B"].map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-2">
              {Array.from({ length: leadingEmpty }).map((_, i) => (
                <div key={`empty-${i}`} className="h-20 rounded-xl bg-slate-50/50 dark:bg-slate-950/30" />
              ))}

              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const st = availabilityByDate.get(dateStr) ?? "FREE";
                const busy = calBusyDate === dateStr;
                const isReserved = st === "BOOKED" || st === "HELD";

                return (
                  <button
                    key={dateStr}
                    type="button"
                    disabled={busy || isReserved}
                    onClick={() => {
                      if (st === "FREE") {
                        void handleBlockDate(dateStr);
                      } else if (st === "BLOCKED") {
                        setUnblockConfirm({ date: dateStr, hallId: activeHallId });
                      }
                    }}
                    className={`flex h-20 flex-col justify-between rounded-xl border p-2 text-left transition ${
                      st === "FREE"
                        ? "border-emerald-200 bg-white hover:border-[#153375] hover:bg-[#F7FAFF] dark:border-emerald-900/50 dark:bg-slate-950"
                        : st === "BLOCKED"
                          ? "border-amber-300 bg-amber-50/80 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30"
                          : "cursor-not-allowed border-[#153375]/30 bg-[#EEF3FC] opacity-90 dark:border-slate-700 dark:bg-slate-800"
                    }`}
                  >
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">{day}</span>
                    <span
                      className={`truncate text-[10px] font-bold ${
                        st === "FREE"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : st === "BLOCKED"
                            ? "text-amber-800 dark:text-amber-300"
                            : "text-[#153375] dark:text-[#F2B84B]"
                      }`}
                    >
                      {busy
                        ? "..."
                        : st === "FREE"
                          ? "Boş · Blokla"
                          : st === "BLOCKED"
                            ? "Oflayn Dolu"
                            : st === "HELD"
                              ? "Hold (15d)"
                              : "Təsdiqli Bron"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : tab === "menu" ? (
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          {/* Packages & Birthday Sets */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {lang === "az" ? "Menyu Paketləri və Ad Günü Setləri" : "Packages & Birthday Sets"}
            </h2>

            <div className="space-y-3">
              {(menu?.packages ?? []).map((p) => (
                <div
                  key={p.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#EEF3FC] px-2 py-0.5 text-[10px] font-bold text-[#153375]">
                        {p.type}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</h3>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatMoney(p.pricePerPerson)} / nəfər · {p.dishes.length} yemək daxildir
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEditPkg(p)}
                    className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Redaktə
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleSavePkg} className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {editingPkgId ? "Paketi redaktə et" : "Yeni paket / ad günü seti"}
                </h3>
                {editingPkgId && (
                  <button type="button" onClick={resetPkgForm} className="text-xs text-slate-400 hover:underline">
                    Ləğv et
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  placeholder="Setin adı (məs. Ad Günü Premium)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex gap-2">
                  <select
                    value={pkgType}
                    onChange={(e) => setPkgType(e.target.value as "STANDARD" | "BIRTHDAY")}
                    className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="STANDARD">STANDARD</option>
                    <option value="BIRTHDAY">BIRTHDAY</option>
                  </select>
                  <input
                    required
                    type="number"
                    min={1}
                    value={pkgPriceAzn}
                    onChange={(e) => setPkgPriceAzn(e.target.value)}
                    placeholder="AZN"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-500">Daxil olan yeməklər:</p>
                <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800">
                  {allVenueDishes.map((d) => (
                    <label key={d.id} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={pkgDishIds.includes(d.id)}
                        onChange={() => togglePkgDish(d.id)}
                      />
                      <span className="flex-1 truncate">{d.name}</span>
                      <span className="text-[11px] text-slate-400">{formatMoney(d.pricePerPerson)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={menuBusy}
                className="w-full rounded-xl bg-[#153375] py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
              >
                {editingPkgId ? "Paketi yenilə" : "+ Paket əlavə et"}
              </button>
            </form>
          </div>

          {/* Dishes & Extras */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {lang === "az" ? "Yeməklər və Əlavələr" : "Dishes & Add-ons"}
            </h2>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {allVenueDishes.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900 dark:text-white">{d.name}</p>
                    <p className="text-slate-500">
                      {d.category} · {formatMoney(d.pricePerPerson)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={menuBusy}
                      onClick={() => void handleToggleDishAvailability(d)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        d.available
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {d.available ? "Aktiv" : "Deaktiv"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditDish(d)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      Düzəlt
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveDish} className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {editingDishId ? "Yeməyi redaktə et" : "Yeni yemək əlavə et"}
                </h3>
                {editingDishId && (
                  <button type="button" onClick={resetDishForm} className="text-xs text-slate-400 hover:underline">
                    Ləğv et
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  placeholder="Yemək adı"
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  required
                  type="number"
                  min={0}
                  value={dishPriceAzn}
                  onChange={(e) => setDishPriceAzn(e.target.value)}
                  placeholder="Qiymət (AZN)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <input
                  required
                  value={dishCategory}
                  onChange={(e) => setDishCategory(e.target.value)}
                  placeholder="Kateqoriya (məs. İsti yemək)"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={dishAvailable}
                    onChange={(e) => setDishAvailable(e.target.checked)}
                  />
                  Əlçatan
                </label>
              </div>

              <button
                type="submit"
                disabled={menuBusy}
                className="w-full rounded-xl bg-[#153375] py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
              >
                {editingDishId ? "Yeməyi yenilə" : "+ Yemək əlavə et"}
              </button>
            </form>
          </div>
        </section>
      ) : (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {lang === "az" ? "Gələn Sifarişlər" : "Incoming Orders"}
            </h2>
            <span className="text-xs text-slate-500">Cəmi: {ordersTotal}</span>
          </div>

          {orders.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Hələ sifariş yoxdur.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-4">Məkan</th>
                    <th className="py-2.5 pr-4">Tarix</th>
                    <th className="py-2.5 pr-4">Qonaq</th>
                    <th className="py-2.5 pr-4">Yekun</th>
                    <th className="py-2.5 pr-4">Beh (20%)</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">{o.venueName}</td>
                      <td className="py-3 pr-4">{o.date}</td>
                      <td className="py-3 pr-4">{o.guests}</td>
                      <td className="py-3 pr-4 font-semibold">{formatMoney(o.quote.total)}</td>
                      <td className="py-3 pr-4 font-semibold text-[#153375] dark:text-[#F2B84B]">
                        {formatMoney(o.quote.deposit)}
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[o.status]}`}
                        >
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={ordersPage <= 1}
                onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Əvvəlki
              </button>
              <span className="font-semibold">
                {ordersPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={ordersPage >= totalPages}
                onClick={() => setOrdersPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Növbəti
              </button>
            </div>
          )}
        </section>
      )}

      {/* Unblock confirmation modal */}
      {unblockConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {lang === "az" ? "Bloku ləğv etmək?" : "Remove offline block?"}
            </h2>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {lang === "az"
                ? `${unblockConfirm.date} tarixi müştərilər üçün yenidən onlayn bron edilə bilən olacaq.`
                : `${unblockConfirm.date} will become available for online customer bookings again.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnblockConfirm(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                {lang === "az" ? "Xeyr" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmUnblock()}
                className="rounded-xl bg-[#153375] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E265A]"
              >
                {lang === "az" ? "Bəli, bloku sil" : "Yes, unblock"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
