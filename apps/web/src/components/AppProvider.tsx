"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import type { components } from "@/lib/api/schema";
import { pickLang, type Lang } from "@/lib/i18n";
import { DEFAULT_COMPARE_IDS } from "@/lib/mockData";

type FirebaseClient = typeof import("@/lib/firebase");
let firebaseClientPromise: Promise<FirebaseClient> | undefined;

function loadFirebaseClient() {
  firebaseClientPromise ??= import("@/lib/firebase");
  return firebaseClientPromise;
}


export type { Lang };
export type User = components["schemas"]["User"];

export interface ProfileMeta {
  name: string;
  email: string;
}

interface ToastItem {
  id: number;
  message: string;
}

interface AppContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  dark: boolean;
  toggleDark: () => void;
  setDarkMode: (v: boolean) => void;
  compareIds: string[];
  toggleCompare: (id: string) => void;
  removeCompare: (id: string) => void;
  favoriteIds: string[];
  toggleFavorite: (id: string) => void;
  guestEstimateCount: number;
  setGuestEstimateCount: (n: number) => void;
  user: User | null;
  firebaseUser: FirebaseUser | null;
  authChecked: boolean;
  authBusy: boolean;
  setUser: (u: User | null) => void;
  refreshUser: () => Promise<User | null>;
  signInWithGoogle: () => Promise<User | null>;
  logout: () => Promise<void>;
  profileMeta: ProfileMeta;
  saveProfileMeta: (next: ProfileMeta) => void;
  profileOpen: boolean;
  setProfileOpen: (v: boolean) => void;
  openOtpModal: (onSuccess?: (user: User) => void) => void;
  completeOtpSuccess: (user: User) => void;
  partnerOpen: boolean;
  setPartnerOpen: (v: boolean) => void;
  notify: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const COMPARE_KEY = "istag_compare_ids";
const FAVORITE_KEY = "istag_favorite_ids";
const LANG_KEY = "istag_lang";
const DARK_KEY = "istag_dark";
const PROFILE_META_KEY = "istag_profile_meta";
const STORE_EVENT = "istag-storage-update";

const EMPTY_FAVS: string[] = [];
const DEFAULT_PROFILE_META: ProfileMeta = {
  name: "Aysel Mammadova",
  email: "aysel@example.com",
};

let cachedCompareRaw: string | null = null;
let cachedCompareVal: string[] = DEFAULT_COMPARE_IDS;
let cachedFavRaw: string | null = null;
let cachedFavVal: string[] = EMPTY_FAVS;
let cachedProfileMetaRaw: string | null = null;
let cachedProfileMetaVal: ProfileMeta = DEFAULT_PROFILE_META;

function subscribeStore(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(STORE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(STORE_EVENT, cb);
  };
}

function getCompareSnapshot(): string[] {
  try {
    const raw = localStorage.getItem(COMPARE_KEY);
    if (raw === null) return DEFAULT_COMPARE_IDS;
    if (raw !== cachedCompareRaw) {
      cachedCompareRaw = raw;
      const parsed = JSON.parse(raw);
      cachedCompareVal = Array.isArray(parsed) ? parsed.slice(0, 3) : DEFAULT_COMPARE_IDS;
    }
    return cachedCompareVal;
  } catch {
    return DEFAULT_COMPARE_IDS;
  }
}

function getCompareServerSnapshot(): string[] {
  return DEFAULT_COMPARE_IDS;
}

function getFavSnapshot(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_KEY);
    if (raw === null) return EMPTY_FAVS;
    if (raw !== cachedFavRaw) {
      cachedFavRaw = raw;
      const parsed = JSON.parse(raw);
      cachedFavVal = Array.isArray(parsed) ? parsed : EMPTY_FAVS;
    }
    return cachedFavVal;
  } catch {
    return EMPTY_FAVS;
  }
}

function getFavServerSnapshot(): string[] {
  return EMPTY_FAVS;
}

function getLangSnapshot(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "az" || saved === "en" || saved === "ru") return saved;
    return "en";
  } catch {
    return "en";
  }
}

function getLangServerSnapshot(): Lang {
  return "en";
}

function getDarkSnapshot(): boolean {
  try {
    return localStorage.getItem(DARK_KEY) === "1";
  } catch {
    return false;
  }
}

function getDarkServerSnapshot(): boolean {
  return false;
}

function getProfileMetaSnapshot(): ProfileMeta {
  try {
    const raw = localStorage.getItem(PROFILE_META_KEY);
    if (raw === null) return DEFAULT_PROFILE_META;
    if (raw !== cachedProfileMetaRaw) {
      cachedProfileMetaRaw = raw;
      const parsed = JSON.parse(raw) as Partial<ProfileMeta>;
      cachedProfileMetaVal = {
        name: typeof parsed?.name === "string" && parsed.name.trim() ? parsed.name : DEFAULT_PROFILE_META.name,
        email: typeof parsed?.email === "string" && parsed.email.trim() ? parsed.email : DEFAULT_PROFILE_META.email,
      };
    }
    return cachedProfileMetaVal;
  } catch {
    return DEFAULT_PROFILE_META;
  }
}

function getProfileMetaServerSnapshot(): ProfileMeta {
  return DEFAULT_PROFILE_META;
}

function emitStoreChange() {
  window.dispatchEvent(new Event(STORE_EVENT));
}

async function fetchAuthenticatedApiUser(firebaseUser: FirebaseUser | null): Promise<User | null> {
  const headers: Record<string, string> = {};
  if (firebaseUser) {
    const token = await firebaseUser.getIdToken().catch(() => "");
    if (token) headers.Authorization = "Bearer " + token;
  }
  const response = await fetch("/api/v1/auth/me", { cache: "no-store", headers }).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as User | null;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const compareIds = useSyncExternalStore(subscribeStore, getCompareSnapshot, getCompareServerSnapshot);
  const favoriteIds = useSyncExternalStore(subscribeStore, getFavSnapshot, getFavServerSnapshot);
  const lang = useSyncExternalStore(subscribeStore, getLangSnapshot, getLangServerSnapshot);
  const dark = useSyncExternalStore(subscribeStore, getDarkSnapshot, getDarkServerSnapshot);
  const profileMeta = useSyncExternalStore(subscribeStore, getProfileMetaSnapshot, getProfileMetaServerSnapshot);

  const [guestEstimateCount, setGuestEstimateCount] = useState<number>(150);
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const otpCallbackRef = useRef<((u: User) => void) | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const notify = useCallback((message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const saveProfileMeta = useCallback((next: ProfileMeta) => {
    try {
      localStorage.setItem(PROFILE_META_KEY, JSON.stringify(next));
      emitStoreChange();
    } catch {}
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const { auth } = await loadFirebaseClient();
    const currentFb = auth.currentUser;
    setFirebaseUser(currentFb);
    const apiUser = await fetchAuthenticatedApiUser(currentFb);
    setUser(apiUser);
    setAuthChecked(true);
    return apiUser;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsub = () => {};
    void Promise.all([loadFirebaseClient(), import("firebase/auth")]).then(([{ auth }, { onAuthStateChanged }]) => {
      if (cancelled) return;
      unsub = onAuthStateChanged(auth, async (fbUser) => {
        if (cancelled) return;
        setFirebaseUser(fbUser);
        const apiUser = await fetchAuthenticatedApiUser(fbUser);
        if (cancelled) return;
        setUser(apiUser);
        if (apiUser) {
          saveProfileMeta({
            name: apiUser.name ?? fbUser?.displayName ?? "Host",
            email: fbUser?.email ?? getProfileMetaSnapshot().email,
          });
        }
        setAuthChecked(true);
      });
    }).catch(() => {
      if (!cancelled) setAuthChecked(true);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [saveProfileMeta]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser) {
        const token = await firebaseUser.getIdToken().catch(() => "");
        if (token) headers.Authorization = "Bearer " + token;
      }
      const response = await fetch("/api/v1/favorites", { cache: "no-store", headers }).catch(() => null);
      if (!response?.ok) return;
      const data = await response.json().catch(() => null) as { items?: Array<{ venueId?: string }> } | null;
      if (cancelled || !data || !Array.isArray(data.items)) return;
      const ids = data.items.flatMap((item) => typeof item.venueId === "string" ? [item.venueId] : []);
      try {
        localStorage.setItem(FAVORITE_KEY, JSON.stringify(ids));
        emitStoreChange();
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [firebaseUser, user]);

  const logout = useCallback(async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" }).catch(() => null);
    const [{ auth }, { signOut }] = await Promise.all([loadFirebaseClient(), import("firebase/auth")]);
    if (auth.currentUser) {
      await signOut(auth).catch(() => null);
    }
    setFirebaseUser(null);
    setUser(null);
    setProfileOpen(false);
    notify(pickLang(lang, { az: "Hesabdan çıxış edildi", en: "Signed out", ru: "Вы вышли из аккаунта" }));
  }, [lang, notify]);

  const openOtpModal = useCallback((onSuccess?: (u: User) => void) => {
    otpCallbackRef.current = onSuccess ?? null;
    setProfileOpen(true);
  }, []);

  const completeOtpSuccess = useCallback((u: User) => {
    setUser(u);
    setProfileOpen(false);
    const cb = otpCallbackRef.current;
    otpCallbackRef.current = null;
    cb?.(u);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    try {
      const [{ auth, googleProvider }, { signInWithPopup }] = await Promise.all([
        loadFirebaseClient(),
        import("firebase/auth"),
      ]);
      const cred = await signInWithPopup(auth, googleProvider);
      setFirebaseUser(cred.user);
      const apiUser = await fetchAuthenticatedApiUser(cred.user);
      if (!apiUser) {
        notify(pickLang(lang, {
          az: "Bu Google hesabında təsdiqlənmiş telefon nömrəsi yoxdur. Rezervasiya üçün telefonla OTP təsdiqi tələb olunur.",
          en: "This Google account has no verified phone number. Verify a phone with OTP to use reservations.",
          ru: "В аккаунте Google нет подтверждённого номера телефона. Для бронирования подтвердите телефон через OTP.",
        }));
        return null;
      }
      saveProfileMeta({
        name: apiUser.name ?? cred.user.displayName ?? "Host",
        email: cred.user.email ?? getProfileMetaSnapshot().email,
      });
      notify(pickLang(lang, {
        az: "Google hesabı ilə daxil oldunuz!",
        en: "Signed in with Google!",
        ru: "Вход через Google выполнен!",
      }));
      completeOtpSuccess(apiUser);
      return apiUser;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("popup-closed-by-user") && !msg.includes("cancelled-popup-request")) {
        notify(pickLang(lang, {
          az: "Google ilə giriş alınmadı.",
          en: "Google sign-in failed.",
          ru: "Не удалось войти через Google.",
        }));
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [completeOtpSuccess, lang, notify, saveProfileMeta]);

  const setLang = useCallback((l: Lang) => {
    try {
      localStorage.setItem(LANG_KEY, l);
      emitStoreChange();
    } catch {}
  }, []);

  const setDarkMode = useCallback((v: boolean) => {
    try {
      localStorage.setItem(DARK_KEY, v ? "1" : "0");
      emitStoreChange();
    } catch {}
  }, []);

  const toggleDark = useCallback(() => {
    setDarkMode(!getDarkSnapshot());
  }, [setDarkMode]);

  const toggleCompare = useCallback(
    (id: string) => {
      const current = getCompareSnapshot();
      let next: string[];
      if (current.includes(id)) {
        next = current.filter((item) => item !== id);
        notify(
          pickLang(lang, {
            az: "Müqayisədən çıxarıldı",
            en: "Removed from compare shortlist",
            ru: "Удалено из сравнения",
          }),
        );
      } else if (current.length >= 3) {
        notify(
          pickLang(lang, {
            az: "Maksimum 3 məkan müqayisə edilə bilər",
            en: "Compare shortlist holds up to 3 venues",
            ru: "Можно сравнить максимум 3 площадки",
          }),
        );
        return;
      } else {
        next = [...current, id];
        notify(
          pickLang(lang, {
            az: "Müqayisə siyahısına əlavə olundu",
            en: "Added to compare shortlist",
            ru: "Добавлено к сравнению",
          }),
        );
      }
      try {
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
        emitStoreChange();
      } catch {}

    },
    [lang, notify],
  );

  const removeCompare = useCallback(
    (id: string) => {
      const next = getCompareSnapshot().filter((item) => item !== id);
      try {
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
        emitStoreChange();
      } catch {}

      notify(
        pickLang(lang, {
          az: "Müqayisədən çıxarıldı",
          en: "Removed from compare shortlist",
          ru: "Удалено из сравнения",
        }),
      );
    },
    [lang, notify],
  );

  const toggleFavorite = useCallback(
    (id: string) => {
      const current = getFavSnapshot();
      const exists = current.includes(id);
      const next = exists ? current.filter((x) => x !== id) : [...current, id];
      try {
        localStorage.setItem(FAVORITE_KEY, JSON.stringify(next));
        emitStoreChange();
      } catch {}

      if (user) {
        void (async () => {
          const headers: Record<string, string> = { "Content-Type": "application/json" };
          if (firebaseUser) {
            const token = await firebaseUser.getIdToken().catch(() => "");
            if (token) headers.Authorization = "Bearer " + token;
          }
          const response = await fetch("/api/v1/favorites", {
            method: exists ? "DELETE" : "POST",
            headers,
            body: JSON.stringify({ venueId: id }),
          }).catch(() => null);
          if (response && !response.ok && response.status !== 503) {
            notify(pickLang(lang, {
              az: "Seçilmişlər serverə sinxronlaşdırılmadı.",
              en: "Favorites could not be synced.",
              ru: "Не удалось синхронизировать избранное.",
            }));
          }
        })();
      }

      notify(
        exists
          ? pickLang(lang, { az: "Seçilmişlərdən silindi", en: "Removed from saved venues", ru: "Удалено из избранного" })
          : pickLang(lang, { az: "Seçilmişlərə əlavə edildi", en: "Saved to your favorites", ru: "Сохранено в избранное" }),
      );
    },
    [firebaseUser, lang, notify, user],
  );

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        dark,
        toggleDark,
        setDarkMode,
        compareIds,
        toggleCompare,
        removeCompare,
        favoriteIds,
        toggleFavorite,
        guestEstimateCount,
        setGuestEstimateCount,
        user,
        firebaseUser,
        authChecked,
        authBusy,
        setUser,
        refreshUser,
        signInWithGoogle,
        logout,
        profileMeta,
        saveProfileMeta,
        profileOpen,
        setProfileOpen,
        openOtpModal,
        completeOtpSuccess,
        partnerOpen,
        setPartnerOpen,
        notify,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className="pointer-events-auto rounded-xl bg-[#0B1E4B] px-4 py-2.5 text-sm font-medium text-white shadow-lg ring-1 ring-white/15"
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
