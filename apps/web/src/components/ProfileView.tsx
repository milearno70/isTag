"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import type { components } from "@/lib/api/schema";
import { formatWholeAzn } from "@/lib/format";
import { LANG_OPTIONS, pickLang } from "@/lib/i18n";
import { venues } from "@/lib/mockData";
import { SHOW_DEMO_HINTS } from "@/lib/demo";

type Reservation = components["schemas"]["Reservation"];

type ActiveDrawer = null | "edit" | "favorites" | "notifications" | "rewards" | "settings" | "help" | "partnerAccess";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function ProfileView() {
  const {
    lang,
    setLang,
    dark,
    setDarkMode,
    user,
    firebaseUser,
    authBusy,
    signInWithGoogle,
    refreshUser,
    logout,
    openOtpModal,
    profileMeta,
    saveProfileMeta,
    favoriteIds,
    toggleFavorite,
    notify,
  } = useApp();

  const [drawer, setDrawer] = useState<ActiveDrawer>(null);
  const [actionsExpanded, setActionsExpanded] = useState(false);
  const [editName, setEditName] = useState(profileMeta.name);
  const [editEmail, setEditEmail] = useState(profileMeta.email);
  const [notifRead, setNotifRead] = useState(false);
  const [liveReservations, setLiveReservations] = useState<Reservation[]>([]);
  const [liveNotifications, setLiveNotifications] = useState<Array<{ id: string; title: string; body: string; readAt: string | null; type: string; data?: { tableReservationId?: string } | null }>>([]);
  const [notificationsOwnerId, setNotificationsOwnerId] = useState<string | null>(null);
  const [loyalty, setLoyalty] = useState<{ account: { pointsBalance: number; lifetimePoints: number }; transactions: Array<{ id: string; type: string; points: number; description: string | null; createdAt: string }> } | null>(null);
  const [loyaltyOwnerId, setLoyaltyOwnerId] = useState<string | null>(null);
  const [smsPreference, setSmsPreference] = useState<{ phoneVerified: boolean; smsEnabled: boolean; smsConsentAt: string | null } | null>(null);
  const [smsPreferenceLoading, setSmsPreferenceLoading] = useState(false);
  const [smsPreferenceSaving, setSmsPreferenceSaving] = useState(false);

  useEffect(() => {
    if (!user || drawer !== "settings") return;
    let cancelled = false;
    void (async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
      const response = await fetch("/api/v1/notifications/preferences", { cache: "no-store", headers }).catch(() => null);
      if (!response?.ok) throw new Error("Could not load notification preferences");
      const data = await response.json() as { phoneVerified: boolean; smsEnabled: boolean; smsConsentAt: string | null };
      if (!cancelled) setSmsPreference(data);
    })().catch(() => {
      if (!cancelled) setSmsPreference(null);
    }).finally(() => {
      if (!cancelled) setSmsPreferenceLoading(false);
    });
    return () => { cancelled = true; };
  }, [user, firebaseUser, drawer]);

  const updateSmsPreference = async (enabled: boolean) => {
    if (!user || smsPreferenceSaving) return;
    setSmsPreferenceSaving(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
      const response = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH", headers, body: JSON.stringify({ smsEnabled: enabled }),
      });
      const data = await response.json().catch(() => ({})) as { phoneVerified?: boolean; smsEnabled?: boolean; smsConsentAt?: string | null; message?: string };
      if (!response.ok) throw new Error(data.message || "SMS preference update failed");
      setSmsPreference({
        phoneVerified: data.phoneVerified ?? smsPreference?.phoneVerified ?? false,
        smsEnabled: data.smsEnabled ?? enabled,
        smsConsentAt: data.smsConsentAt ?? null,
      });
      notify(pickLang(lang, {
        az: enabled ? "SMS bildirişlərinə razılıq aktiv edildi." : "SMS bildirişləri söndürüldü.",
        en: enabled ? "SMS notifications enabled." : "SMS notifications disabled.",
        ru: enabled ? "SMS-уведомления включены." : "SMS-уведомления отключены.",
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : pickLang(lang, { az: "Parametr dəyişdirilə bilmədi.", en: "Could not update preference.", ru: "Не удалось обновить настройку." }));
    } finally {
      setSmsPreferenceSaving(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const loadReservations = async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
      const res = await fetch("/api/v1/reservations?scope=active", { cache: "no-store", headers });
      const data = res.ok ? (await res.json()) as { items: Reservation[] } : { items: [] };
      if (!cancelled) setLiveReservations(data.items ?? []);
    };
    void loadReservations().catch(() => { if (!cancelled) setLiveReservations([]); });
    return () => {
      cancelled = true;
    };
  }, [user, firebaseUser]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
      const response = await fetch("/api/v1/notifications", { cache: "no-store", headers }).catch(() => null);
      if (!response?.ok) return;
      const data = await response.json().catch(() => null) as { items?: Array<{ id: string; title: string; body: string; readAt: string | null; type: string; data?: { tableReservationId?: string } | null }> } | null;
      if (!cancelled && Array.isArray(data?.items)) {
        setLiveNotifications(data.items);
        setNotificationsOwnerId(user.id);
      }
    })();
    return () => { cancelled = true; };
  }, [user, firebaseUser]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
      const response = await fetch("/api/v1/loyalty", { cache: "no-store", headers }).catch(() => null);
      if (!response?.ok) return;
      const data = await response.json().catch(() => null);
      if (!cancelled && data?.account) {
        setLoyalty(data);
        setLoyaltyOwnerId(user.id);
      }
    })();
    return () => { cancelled = true; };
  }, [user, firebaseUser]);

  const markAllNotificationsRead = async () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) headers.Authorization = "Bearer " + (await firebaseUser.getIdToken().catch(() => ""));
    await fetch("/api/v1/notifications", { method: "PATCH", headers, body: JSON.stringify({ markAllRead: true }) }).catch(() => null);
    const readAt = new Date().toISOString();
    setLiveNotifications((items) => items.map((item) => ({ ...item, readAt })));
    setNotifRead(true);
  };

  const displayName = user?.name || profileMeta.name || pickLang(lang, { az: "Qonaq", en: "Guest", ru: "Гость" });
  const displaySub = user
    ? `${user.phone}${profileMeta.email ? ` · ${profileMeta.email}` : ""}`
    : profileMeta.email;
  const initials = getInitials(displayName);
  const favoriteVenues = venues.filter((v) => favoriteIds.includes(v.id));
  const activeReservations = user ? liveReservations : [];

  const openSettingsDrawer = () => {
    setSmsPreference(null);
    setSmsPreferenceLoading(Boolean(user));
    setDrawer("settings");
  };

  const openEditDrawer = () => {
    setEditName(user?.name || profileMeta.name);
    setEditEmail(profileMeta.email);
    setDrawer("edit");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = editName.trim();
    const cleanedEmail = editEmail.trim();

    if (!cleanedName) {
      notify(pickLang(lang, {
        az: "Ad boş ola bilməz.",
        en: "Name is required.",
        ru: "Имя обязательно.",
      }));
      return;
    }

    try {
      if (user) {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (firebaseUser) {
          const token = await firebaseUser.getIdToken();
          if (!token) throw new Error("Authentication token is unavailable.");
          headers.Authorization = "Bearer " + token;
        }

        const response = await fetch("/api/v1/auth/me", {
          method: "PATCH",
          headers,
          body: JSON.stringify({ name: cleanedName }),
        });
        const data = await response.json().catch(() => ({})) as { message?: string };
        if (!response.ok) {
          throw new Error(data.message || pickLang(lang, {
            az: "Profil serverdə yenilənə bilmədi.",
            en: "The profile could not be updated on the server.",
            ru: "Не удалось обновить профиль на сервере.",
          }));
        }
        await refreshUser();
      }

      saveProfileMeta({ name: cleanedName, email: cleanedEmail || profileMeta.email });
      setDrawer(null);
      notify(pickLang(lang, {
        az: "Profil məlumatları yeniləndi.",
        en: "Profile updated.",
        ru: "Профиль обновлён.",
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : pickLang(lang, {
        az: "Profil məlumatları yenilənə bilmədi.",
        en: "Could not update profile.",
        ru: "Не удалось обновить профиль.",
      }));
    }
  };

  const fallbackNotifications =
    activeReservations.length > 0
      ? activeReservations.slice(0, 5).map((r) => ({
          id: r.id,
          title:
            r.status === "HELD"
              ? pickLang(lang, {
                  az: `${r.venueName} — Hold aktivdir`,
                  en: `${r.venueName} — Hold active`,
                  ru: `${r.venueName} — Бронь активна`,
                })
              : pickLang(lang, {
                  az: `${r.venueName} təsdiqləndi`,
                  en: `${r.venueName} confirmed`,
                  ru: `${r.venueName} подтверждён`,
                }),
          body:
            r.status === "HELD"
              ? pickLang(lang, {
                  az: `${r.date} tarixi (${r.guests} qonaq) üçün beh ödənişini tamamlayın.`,
                  en: `Complete your deposit for ${r.date} (${r.guests} guests).`,
                  ru: `Завершите оплату депозита на ${r.date} (${r.guests} гостей).`,
                })
              : pickLang(lang, {
                  az: `${r.date} tarixi üçün PDF qəbz və zal detalları hazırdır.`,
                  en: `Your PDF receipt and hall details for ${r.date} are ready.`,
                  ru: `PDF-квитанция и детали на ${r.date} готовы.`,
                }),
          href: `/reservations/${r.id}`,
        }))
      : [
          {
            id: "n1",
            title: pickLang(lang, {
              az: "Shirvanshah Garden — Hold aktivdir",
              en: "Shirvanshah Garden — Hold active",
              ru: "Shirvanshah Garden — Бронь активна",
            }),
            body: pickLang(lang, {
              az: "22 Dekabr tarixi üçün 15 dəqiqəlik beh müddəti mövcuddur.",
              en: "15-minute deposit hold window is active for Dec 22.",
              ru: "Доступно 15-минутное удержание даты на 22 декабря.",
            }),
            href: "/reservations?tab=pending",
          },
          {
            id: "n2",
            title: pickLang(lang, {
              az: "Buta Palace təsdiqləndi",
              en: "Buta Palace booking confirmed",
              ru: "Buta Palace подтверждён",
            }),
            body: pickLang(lang, {
              az: "PDF qəbz və zal detalları şəxsi kabinetdə hazırdır.",
              en: "Your PDF receipt and hall details are ready in Reservations.",
              ru: "PDF-квитанция и детали зала готовы в разделе бронирований.",
            }),
            href: "/reservations?tab=upcoming",
          },
        ];

  const hasLoadedNotifications = Boolean(user && notificationsOwnerId === user.id);
  const currentNotifications = hasLoadedNotifications ? liveNotifications : [];
  const currentLoyalty = user && loyaltyOwnerId === user.id ? loyalty : null;
  const notifications = hasLoadedNotifications
    ? currentNotifications.map((item) => ({ ...item, href: item.type === "WAITLIST_OFFER" ? "/waitlist" : item.data?.tableReservationId ? "/table-reservations" : "/reservations" }))
    : fallbackNotifications;
  const unreadCount = hasLoadedNotifications
    ? currentNotifications.filter((item) => !item.readAt).length
    : (notifRead ? 0 : fallbackNotifications.length);

  const menuRows: {
    id: string;
    label: string;
    href?: string;
    action?: () => void;
    badge?: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: "reservations",
      label: pickLang(lang, { az: "Rezervasiyalarım", en: "My Reservations", ru: "Мои бронирования" }),
      href: "/reservations",
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      ),
    },
    {
      id: "upcoming",
      label: pickLang(lang, { az: "Yaxınlaşan tədbirlər", en: "Upcoming Reservations", ru: "Предстоящие события" }),
      href: "/reservations?tab=upcoming",
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      ),
    },
    {
      id: "pending",
      label: pickLang(lang, { az: "Gözləyən sorğular", en: "Pending Requests", ru: "Ожидающие запросы" }),
      href: "/reservations?tab=pending",
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4l2.5 2.5" />
        </svg>
      ),
    },
    {
      id: "history",
      label: pickLang(lang, { az: "Rezervasiya tarixçəsi", en: "Reservation History", ru: "История бронирований" }),
      href: "/reservations?tab=history",
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M8 10h8M8 14h5" />
        </svg>
      ),
    },
    {
      id: "favorites",
      label: pickLang(lang, { az: "Seçilmişlər", en: "Favorites", ru: "Избранное" }),
      action: () => setDrawer("favorites"),
      badge: favoriteVenues.length > 0 ? favoriteVenues.length : undefined,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
      ),
    },
    {
      id: "rewards",
      label: pickLang(lang, { az: "Bonuslarım", en: "My Rewards", ru: "Мои бонусы" }),
      action: () => setDrawer("rewards"),
      badge: currentLoyalty?.account.pointsBalance ? currentLoyalty.account.pointsBalance : undefined,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9L12 3Z" />
        </svg>
      ),
    },
    {
      id: "notifications",
      label: pickLang(lang, { az: "Bildirişlər", en: "Notifications", ru: "Уведомления" }),
      action: () => {
        setDrawer("notifications");
        void markAllNotificationsRead();
      },
      badge: unreadCount > 0 ? unreadCount : undefined,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      ),
    },
    {
      id: "personal",
      label: pickLang(lang, { az: "Şəxsi məlumatlar", en: "Personal Information", ru: "Личные данные" }),
      action: openEditDrawer,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      ),
    },
    {
      id: "settings",
      label: pickLang(lang, { az: "Hesab tənzimləmələri", en: "Account Settings", ru: "Настройки аккаунта" }),
      action: openSettingsDrawer,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      ),
    },
    {
      id: "help",
      label: pickLang(lang, { az: "Kömək və dəstək", en: "Help & Support", ru: "Помощь и поддержка" }),
      action: () => setDrawer("help"),
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <circle cx="12" cy="17" r=".5" fill="currentColor" />
        </svg>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">
          {pickLang(lang, { az: "Profil", en: "Profile", ru: "Профиль" })}
        </span>
      </nav>

      {/* Top Page Title + Settings Gear */}
      <header className="mt-5 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {pickLang(lang, { az: "Profil", en: "Profile", ru: "Профиль" })}
        </h1>
        <button
          type="button"
          onClick={openSettingsDrawer}
          aria-label={pickLang(lang, { az: "Tənzimləmələr", en: "Settings", ru: "Настройки" })}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
        </button>
      </header>

      {/* Centered Avatar & Name */}
      <section className="mt-6 flex flex-col items-center text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#DCE6FA] text-xl font-extrabold text-[#153375] shadow-xs dark:bg-slate-800 dark:text-[#F2B84B]">
          {initials}
        </div>
        <h2 className="mt-3.5 text-lg font-extrabold text-slate-900 dark:text-white">{displayName}</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{displaySub}</p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={openEditDrawer}
            className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {pickLang(lang, { az: "Profili redaktə et", en: "Edit Profile", ru: "Редактировать" })}
          </button>
          {user && (
            <span className="rounded-lg bg-[#EEF3FC] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
              {user.role}
            </span>
          )}
        </div>
      </section>

      {/* Grouped Navigation Card */}
      <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {menuRows.map((row) => {
            const inner = (
              <div className="flex w-full items-center justify-between px-5 py-3.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/70">
                <span className="flex items-center gap-3 text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                  <span className="text-slate-400 dark:text-slate-400">{row.icon}</span>
                  <span>{row.label}</span>
                </span>
                <span className="flex items-center gap-2">
                  {typeof row.badge === "number" && (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#EEF3FC] px-1.5 text-[11px] font-bold text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
                      {row.badge}
                    </span>
                  )}
                  <span className="text-slate-400 text-sm">›</span>
                </span>
              </div>
            );

            return (
              <li key={row.id}>
                {row.href ? (
                  <Link href={row.href} className="block">
                    {inner}
                  </Link>
                ) : (
                  <button type="button" onClick={row.action} className="block w-full">
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Quick Links Card */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, { az: "Sürətli keçidlər", en: "Quick Links", ru: "Быстрые ссылки" })}
        </h3>
        <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Link
            href="/reservations"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#153375] transition hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B] dark:hover:bg-slate-800"
          >
            <span>{pickLang(lang, { az: "Rezervasiyalarım", en: "My Reservations", ru: "Мои бронирования" })}</span>
            <span aria-hidden="true">↗</span>
          </Link>
          <button
            type="button"
            onClick={() => setDrawer("favorites")}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#153375] transition hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B] dark:hover:bg-slate-800"
          >
            <span>{pickLang(lang, { az: "Seçilmiş məkanlar", en: "Favorite Venues", ru: "Избранные площадки" })}</span>
            <span aria-hidden="true">↗</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawer("notifications");
              setNotifRead(true);
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#153375] transition hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B] dark:hover:bg-slate-800"
          >
            <span>{pickLang(lang, { az: "Bildirişlər", en: "Notifications", ru: "Уведомления" })}</span>
            <span aria-hidden="true">↗</span>
          </button>
          <button
            type="button"
            onClick={openSettingsDrawer}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#153375] transition hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B] dark:hover:bg-slate-800"
          >
            <span>{pickLang(lang, { az: "Tənzimləmələr", en: "Settings", ru: "Настройки" })}</span>
            <span aria-hidden="true">↗</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawer("help")}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#153375] transition hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B] dark:hover:bg-slate-800"
          >
            <span>{pickLang(lang, { az: "Kömək və dəstək", en: "Help & Support", ru: "Помощь и поддержка" })}</span>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </section>

      {/* Partner Access Card */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, { az: "Partnyor və İdarəçi Girişi", en: "Partner Access", ru: "Доступ партнёра" })}
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {pickLang(lang, {
            az: "Məkan idarəetməsi və ya platforma nəzarəti üçün SMS OTP rolu ilə panelə keçid edin.",
            en: "Switch to Partner Operations or Administrator Panel using SMS OTP role authentication.",
            ru: "Перейдите в панель партнёра или администратора после входа по SMS OTP.",
          })}
        </p>

        <div className="mt-3.5">
          {user?.role === "ADMIN" ? (
            <Link
              href="/admin"
              className="flex w-full items-center justify-center rounded-xl border border-[#F2B84B]/70 bg-[#FFF8E6] px-4 py-2.5 text-xs font-bold text-[#153375] transition hover:bg-[#FFF0CC] dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-[#F2B84B]"
            >
              {pickLang(lang, {
                az: "Administrator Panelinə keç",
                en: "Open Administrator Panel",
                ru: "Открыть панель администратора",
              })}
            </Link>
          ) : user?.role === "PARTNER" ? (
            <Link
              href="/partner"
              className="flex w-full items-center justify-center rounded-xl border border-[#F2B84B]/70 bg-[#FFF8E6] px-4 py-2.5 text-xs font-bold text-[#153375] transition hover:bg-[#FFF0CC] dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-[#F2B84B]"
            >
              {pickLang(lang, {
                az: "Partnyor Panelinə keç",
                en: "Open Partner Panel",
                ru: "Открыть панель партнёра",
              })}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setDrawer("partnerAccess")}
              className="flex w-full items-center justify-center rounded-xl border border-[#F2B84B]/70 bg-[#FFF8E6] px-4 py-2.5 text-xs font-bold text-[#153375] transition hover:bg-[#FFF0CC] dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-[#F2B84B]"
            >
              {pickLang(lang, {
                az: "Partnyor / Administrator Panelinə keç",
                en: "Switch to Administrator Panel",
                ru: "Перейти в панель администратора",
              })}
            </button>
          )}
        </div>
      </section>

      {/* Account Actions Card */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setActionsExpanded((v) => !v)}
          className="flex w-full items-center justify-center px-5 py-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/70"
        >
          {pickLang(lang, { az: "Hesab əməliyyatları", en: "Account Actions", ru: "Действия с аккаунтом" })}
        </button>

        {actionsExpanded && (
          <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-100 px-5 py-4 dark:border-slate-800">
            {!firebaseUser && (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void signInWithGoogle()}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:hover:bg-slate-800"
              >
                {authBusy
                  ? pickLang(lang, { az: "Qoşulur...", en: "Connecting...", ru: "Подключение..." })
                  : pickLang(lang, { az: "Google ilə daxil ol", en: "Sign in with Google", ru: "Войти через Google" })}
              </button>
            )}

            <button
              type="button"
              onClick={() => openOtpModal()}
              className="rounded-xl bg-[#153375] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E265A]"
            >
              {user
                ? pickLang(lang, { az: "Hesabı dəyiş (SMS OTP)", en: "Switch Account (SMS OTP)", ru: "Сменить аккаунт (SMS OTP)" })
                : pickLang(lang, { az: "SMS OTP ilə daxil ol", en: "Sign in with SMS OTP", ru: "Войти по SMS OTP" })}
            </button>

            {user && (
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-xl border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/30"
              >
                {pickLang(lang, { az: "Çıxış et", en: "Sign out", ru: "Выйти" })}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Contextual Modals for Profile Sub-actions */}
      {drawer === "edit" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, { az: "Profili redaktə et", en: "Edit Profile", ru: "Редактировать профиль" })}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {pickLang(lang, { az: "Ad və soyad", en: "Full name", ru: "Имя и фамилия" })}
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {pickLang(lang, { az: "E-poçt ünvanı", en: "Email address", ru: "Электронная почта" })}
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
              {user && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                  {pickLang(lang, { az: "Təsdiqlənmiş nömrə:", en: "Verified phone:", ru: "Подтверждённый номер:" })}{" "}
                  <strong>{user.phone}</strong>
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDrawer(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  {pickLang(lang, { az: "Ləğv et", en: "Cancel", ru: "Отмена" })}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#153375] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E265A]"
                >
                  {pickLang(lang, { az: "Yadda saxla", en: "Save changes", ru: "Сохранить" })}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {drawer === "favorites" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, {
                  az: `Seçilmiş məkanlar (${favoriteVenues.length})`,
                  en: `Favorite Venues (${favoriteVenues.length})`,
                  ru: `Избранные площадки (${favoriteVenues.length})`,
                })}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {favoriteVenues.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-700">
                <p className="text-xs text-slate-500">
                  {pickLang(lang, {
                    az: "Hələ bəyənilmiş məkan yoxdur.",
                    en: "You haven't saved any venues yet.",
                    ru: "Вы ещё не добавили площадки в избранное.",
                  })}
                </p>
                <Link
                  href="/venues"
                  onClick={() => setDrawer(null)}
                  className="mt-3 inline-block rounded-lg bg-[#153375] px-4 py-2 text-xs font-semibold text-white"
                >
                  {pickLang(lang, { az: "Məkanları kəşf et", en: "Explore venues", ru: "Смотреть площадки" })}
                </Link>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {favoriteVenues.map((v) => (
                  <li
                    key={v.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800"
                  >
                    <Link
                      href={`/venues/${v.id}`}
                      onClick={() => setDrawer(null)}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <Image
                        src={v.coverUrl}
                        alt={v.name}
                        width={64}
                        height={48}
                        unoptimized
                        className="h-12 w-16 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{v.name}</p>
                        <p className="text-[11px] text-slate-500">{formatWholeAzn(v.minPerPerson)}</p>
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(v.id)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      {pickLang(lang, { az: "Sil", en: "Remove", ru: "Убрать" })}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {drawer === "rewards" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{pickLang(lang, { az: "IS-TAG Rewards", en: "IS-TAG Rewards", ru: "IS-TAG Rewards" })}</h2>
              <button type="button" onClick={() => setDrawer(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">✕</button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#F8F5EC] p-4 dark:bg-slate-800">
                <p className="text-xs text-slate-500">{pickLang(lang, { az: "Mövcud bal", en: "Available points", ru: "Доступные баллы" })}</p>
                <p className="mt-1 text-2xl font-bold text-[#153375] dark:text-[#F2B84B]">{currentLoyalty?.account.pointsBalance ?? 0}</p>
              </div>
              <div className="rounded-xl bg-[#F8F5EC] p-4 dark:bg-slate-800">
                <p className="text-xs text-slate-500">{pickLang(lang, { az: "Toplam qazanılan", en: "Lifetime earned", ru: "Всего заработано" })}</p>
                <p className="mt-1 text-2xl font-bold text-[#153375] dark:text-[#F2B84B]">{currentLoyalty?.account.lifetimePoints ?? 0}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">{pickLang(lang, { az: "Tamamlanmış restoran ziyarətinə görə bonus xalları texniki xidmət prosesi işlədikdən sonra hesablanır. Xalların istifadəsi hələ aktiv deyil.", en: "Visit points are credited after the maintenance job marks a restaurant visit complete. Redemption is not enabled yet.", ru: "Баллы начисляются после завершения визита. Использование баллов пока не включено." })}</p>
            <h3 className="mt-6 text-sm font-bold text-slate-900 dark:text-white">{pickLang(lang, { az: "Əməliyyat tarixçəsi", en: "Points history", ru: "История баллов" })}</h3>
            <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
              {(currentLoyalty?.transactions ?? []).map((transaction) => (
                <li key={transaction.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-300">{transaction.description || transaction.type}</span>
                  <strong className={transaction.points > 0 ? "text-emerald-600" : "text-rose-600"}>{transaction.points > 0 ? "+" : ""}{transaction.points}</strong>
                </li>
              ))}
              {!currentLoyalty?.transactions.length && <li className="text-xs text-slate-500">{pickLang(lang, { az: "Hələ bonus əməliyyatı yoxdur.", en: "No reward activity yet.", ru: "Пока нет операций с бонусами." })}</li>}
            </ul>
          </div>
        </div>
      )}

      {drawer === "notifications" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, { az: "Bildirişlər", en: "Notifications", ru: "Уведомления" })}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <ul className="mt-4 space-y-2.5">
              {notifications.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    onClick={() => setDrawer(null)}
                    className="block rounded-xl border border-slate-200 p-3.5 transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/70"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{n.body}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {drawer === "settings" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, { az: "Hesab tənzimləmələri", en: "Account Settings", ru: "Настройки аккаунта" })}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {pickLang(lang, { az: "Dil seçimi", en: "Language", ru: "Язык интерфейса" })}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {LANG_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLang(opt.code)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        lang === opt.code
                          ? "border-[#153375] bg-[#153375] text-white"
                          : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700" aria-labelledby="sms-preferences-title">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 id="sms-preferences-title" className="text-sm font-bold text-slate-900 dark:text-white">
                      {pickLang(lang, { az: "SMS bildirişləri", en: "SMS notifications", ru: "SMS-уведомления" })}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                      {pickLang(lang, {
                        az: "Rezervasiya təsdiqi, ödəniş və gözləmə siyahısı ilə bağlı vacib xidmət SMS-ləri. Marketinq mesajları daxil deyil.",
                        en: "Important service SMS about booking updates, payments and waitlist offers. Marketing messages are not included.",
                        ru: "Важные сервисные SMS о бронировании, платежах и листе ожидания. Рекламные сообщения не включены.",
                      })}
                    </p>
                  </div>
                  {smsPreferenceLoading ? <span className="text-xs text-slate-400">{pickLang(lang, { az: "Yüklənir…", en: "Loading…", ru: "Загрузка…" })}</span> : (
                    <button type="button" role="switch" aria-label={pickLang(lang, { az: "SMS bildirişləri", en: "SMS notifications", ru: "SMS-уведомления" })} aria-checked={Boolean(smsPreference?.smsEnabled)} disabled={!smsPreference?.phoneVerified || smsPreferenceSaving}
                      onClick={() => void updateSmsPreference(!smsPreference?.smsEnabled)}
                      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${smsPreference?.smsEnabled ? "bg-[#153375]" : "bg-slate-300 dark:bg-slate-600"}`}>
                      <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${smsPreference?.smsEnabled ? "left-6" : "left-1"}`} />
                    </button>
                  )}
                </div>
                {!smsPreferenceLoading && !smsPreference?.phoneVerified && (
                  <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                    {pickLang(lang, { az: "SMS bildirişlərini aktivləşdirmək üçün telefon nömrəniz təsdiqlənməlidir.", en: "Verify your phone number before enabling SMS notifications.", ru: "Подтвердите номер телефона, чтобы включить SMS." })}
                  </p>
                )}
                {smsPreference?.smsEnabled && (
                  <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                    {pickLang(lang, { az: "Razılıq verdiyiniz tarix: ", en: "Consent recorded: ", ru: "Согласие записано: " })}
                    {smsPreference.smsConsentAt ? new Date(smsPreference.smsConsentAt).toLocaleString() : "—"}
                  </p>
                )}
                <p className="mt-2 text-[11px] leading-4 text-slate-400">
                  {pickLang(lang, {
                    az: "SMS operator tariflərinə uyğun ödəniş yarada bilər. İstənilən vaxt bu parametrdən imtina edə bilərsiniz. Söndürdükdə növbədə olan göndərilməmiş SMS-lər ləğv edilir; artıq provayderə ötürülən mesaj geri çağırıla bilməz.",
                    en: "Your carrier may charge for SMS. You can opt out at any time. Turning this off cancels queued messages, but cannot recall a message already handed to the provider.",
                    ru: "Оператор может взимать плату за SMS. Отказаться можно в любое время. Отключение отменяет ожидающие сообщения, но не отзывает уже переданные провайдеру.",
                  })}
                </p>
              </section>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {pickLang(lang, { az: "Görünüş rejimi", en: "Appearance", ru: "Оформление" })}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDarkMode(false)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      !dark
                        ? "border-[#153375] bg-[#EEF3FC] text-[#153375]"
                        : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    }`}
                  >
                    ☀ {pickLang(lang, { az: "İşıqlı rejim", en: "Light mode", ru: "Светлая тема" })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDarkMode(true)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      dark
                        ? "border-[#F2B84B] bg-slate-800 text-[#F2B84B]"
                        : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    }`}
                  >
                    ☾ {pickLang(lang, { az: "Qaranlıq rejim", en: "Dark mode", ru: "Тёмная тема" })}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {drawer === "help" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, { az: "Kömək və dəstək", en: "Help & Support", ru: "Помощь и поддержка" })}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <p>
                {pickLang(lang, {
                  az: "Rezervasiya, beh ödənişi və menyu dəyişiklikləri ilə bağlı Bakı konsyerj komandamız hər gün 09:00–22:00 xidmətinizdədir.",
                  en: "Our Baku event concierge team is available daily 09:00–22:00 for booking assistance, deposit holds, and custom menus.",
                  ru: "Наша служба поддержки в Баку работает ежедневно с 09:00 до 22:00 по вопросам бронирования и депозитов.",
                })}
              </p>
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800">
                <p className="font-bold text-slate-900 dark:text-white">+994 12 000 00 00</p>
                <p className="mt-0.5 text-slate-500">concierge@istag.az</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {drawer === "partnerAccess" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, {
                  az: "Partnyor və Admin Portalları",
                  en: "Partner & Admin Portals",
                  ru: "Порталы партнёра и админа",
                })}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {pickLang(lang, {
                az: "Öz hesabınızla SMS OTP girişi edərək müvafiq paneli aça bilərsiniz:",
                en: "Sign in with your account via SMS OTP to open either portal:",
                ru: "Войдите в свой аккаунт по SMS OTP, чтобы открыть нужную панель:",
              })}
            </p>
            <div className="mt-4 space-y-2.5 text-xs">
              <Link
                href="/partner"
                onClick={() => setDrawer(null)}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {pickLang(lang, { az: "Partnyor Paneli", en: "Partner Panel", ru: "Панель партнёра" })}
                  </p>
                  {SHOW_DEMO_HINTS && <p className="text-slate-500">+994502223344 · OTP: 123456</p>}
                </div>
                <span className="font-semibold text-[#153375] dark:text-[#F2B84B]">→</span>
              </Link>
              <Link
                href="/admin"
                onClick={() => setDrawer(null)}
                className="flex items-center justify-between rounded-xl border border-[#F2B84B]/70 bg-[#FFF8E6] p-3.5 hover:bg-[#FFF0CC] dark:border-amber-700/60 dark:bg-amber-950/30"
              >
                <div>
                  <p className="font-bold text-[#153375] dark:text-[#F2B84B]">
                    {pickLang(lang, { az: "Super Admin Paneli", en: "Administrator Panel", ru: "Панель администратора" })}
                  </p>
                  {SHOW_DEMO_HINTS && <p className="text-slate-600 dark:text-slate-300">+994509990000 · OTP: 123456</p>}
                </div>
                <span className="font-semibold text-[#153375] dark:text-[#F2B84B]">→</span>
              </Link>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawer(null);
                openOtpModal();
              }}
              className="mt-4 w-full rounded-xl bg-[#153375] py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
            >
              {pickLang(lang, { az: "SMS OTP ilə daxil ol", en: "Sign in with SMS OTP", ru: "Войти по SMS OTP" })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
