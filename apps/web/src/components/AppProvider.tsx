"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import type { components } from "@/lib/api/schema";
import { pickLang, type Lang } from "@/lib/i18n";
import { DEFAULT_COMPARE_IDS } from "@/lib/mockData";

type FirebaseClient = typeof import("@/lib/firebase");
type FirestoreRepo = typeof import("@/lib/firestoreRepo");
let firebaseClientPromise: Promise<FirebaseClient> | undefined;
let firestoreRepoPromise: Promise<FirestoreRepo> | undefined;

function loadFirebaseClient() {
  firebaseClientPromise ??= import("@/lib/firebase");
  return firebaseClientPromise;
}

function loadFirestoreRepo() {
  firestoreRepoPromise ??= import("@/lib/firestoreRepo");
  return firestoreRepoPromise;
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
    const [{ auth }, { syncFirebaseUserProfile }] = await Promise.all([loadFirebaseClient(), loadFirestoreRepo()]);
    const currentFb = auth.currentUser;
    if (currentFb) {
      try {
        const synced = await syncFirebaseUserProfile(currentFb);
        setFirebaseUser(currentFb);
        setUser(synced);
        setAuthChecked(true);
        return synced;
      } catch {
        // Fall through to OTP check
      }
    }
    try {
      const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        setAuthChecked(true);
        return null;
      }
      const data = (await res.json()) as User;
      setUser(data);
      setAuthChecked(true);
      return data;
    } catch {
      setUser(null);
      setAuthChecked(true);
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    let unsub = () => {};
    void Promise.all([loadFirebaseClient(), loadFirestoreRepo(), import("firebase/auth")]).then(([{ auth }, { loadUserPreferences, syncFirebaseUserProfile }, { onAuthStateChanged }]) => {
      if (cancelled) return;
      unsub = onAuthStateChanged(auth, async (fbUser) => {
        if (cancelled) return;
        setFirebaseUser(fbUser);
        if (fbUser) {
          try {
            const synced = await syncFirebaseUserProfile(fbUser);
            if (cancelled) return;
            setUser(synced);
            saveProfileMeta({
              name: synced.name ?? fbUser.displayName ?? "Host",
              email: fbUser.email ?? getProfileMetaSnapshot().email,
            });
            const prefs = await loadUserPreferences(fbUser.uid).catch(() => null);
            if (!cancelled && prefs) {
              try {
                localStorage.setItem(FAVORITE_KEY, JSON.stringify(prefs.favoriteIds));
                localStorage.setItem(COMPARE_KEY, JSON.stringify(prefs.compareIds));
                emitStoreChange();
              } catch {}
            }
            if (!cancelled) setAuthChecked(true);
            return;
          } catch {
            // Fall back to OTP session check if Firestore sync fails temporarily
          }
        }

        try {
          const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
          const data = res.ok ? ((await res.json()) as User) : null;
          if (!cancelled) {
            setUser(data);
            setAuthChecked(true);
          }
        } catch {
          if (!cancelled) {
            setUser(null);
            setAuthChecked(true);
          }
        }
      });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [saveProfileMeta]);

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
      const { loadUserPreferences, syncFirebaseUserProfile } = await loadFirestoreRepo();
      const cred = await signInWithPopup(auth, googleProvider);
      setFirebaseUser(cred.user);
      const synced = await syncFirebaseUserProfile(cred.user);
      saveProfileMeta({
        name: synced.name ?? cred.user.displayName ?? "Host",
        email: cred.user.email ?? getProfileMetaSnapshot().email,
      });
      const prefs = await loadUserPreferences(cred.user.uid).catch(() => null);
      if (prefs) {
        try {
          localStorage.setItem(FAVORITE_KEY, JSON.stringify(prefs.favoriteIds));
          localStorage.setItem(COMPARE_KEY, JSON.stringify(prefs.compareIds));
          emitStoreChange();
        } catch {}
      }
      notify(
        pickLang(lang, {
          az: "Google hesabı ilə daxil oldunuz!",
          en: "Signed in with Google!",
          ru: "Вход через Google выполнен!",
        }),
      );
      completeOtpSuccess(synced);
      return synced;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("popup-closed-by-user") && !msg.includes("cancelled-popup-request")) {
        notify(
          pickLang(lang, {
            az: "Google ilə giriş alınmadı.",
            en: "Google sign-in failed.",
            ru: "Не удалось войти через Google.",
          }),
        );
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
      if (firebaseUser) {
        void loadFirestoreRepo().then(({ saveUserPreferences }) => saveUserPreferences(firebaseUser.uid, getFavSnapshot(), next)).catch(() => {});
      }
    },
    [firebaseUser, lang, notify],
  );

  const removeCompare = useCallback(
    (id: string) => {
      const next = getCompareSnapshot().filter((item) => item !== id);
      try {
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
        emitStoreChange();
      } catch {}
      if (firebaseUser) {
        void loadFirestoreRepo().then(({ saveUserPreferences }) => saveUserPreferences(firebaseUser.uid, getFavSnapshot(), next)).catch(() => {});
      }
      notify(
        pickLang(lang, {
          az: "Müqayisədən çıxarıldı",
          en: "Removed from compare shortlist",
          ru: "Удалено из сравнения",
        }),
      );
    },
    [firebaseUser, lang, notify],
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
      if (firebaseUser) {
        void loadFirestoreRepo().then(({ saveUserPreferences }) => saveUserPreferences(firebaseUser.uid, next, getCompareSnapshot())).catch(() => {});
      }
      notify(
        exists
          ? pickLang(lang, {
              az: "Seçilmişlərdən silindi",
              en: "Removed from saved venues",
              ru: "Удалено из избранного",
            })
          : pickLang(lang, {
              az: "Seçilmişlərə əlavə edildi",
              en: "Saved to your favorites",
              ru: "Сохранено в избранное",
            }),
      );
    },
    [firebaseUser, lang, notify],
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
