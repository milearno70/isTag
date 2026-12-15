"use client";

import { useSyncExternalStore } from "react";
import { useApp } from "@/components/AppProvider";
import { pickLang } from "@/lib/i18n";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

const getSnapshot = () => navigator.onLine;
const getServerSnapshot = () => true;

export function OfflineBanner() {
  const { lang } = useApp();
  const online = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 bg-amber-500 px-4 py-2 text-center text-xs font-semibold text-slate-900"
    >
      {pickLang(lang, {
        az: "İnternet bağlantısı yoxdur. Bağlantı bərpa olunana qədər yeni məlumat yüklənməyəcək.",
        en: "You are offline. New data will not load until the connection is back.",
        ru: "Нет подключения к интернету. Новые данные не загрузятся, пока связь не восстановится.",
      })}
    </div>
  );
}
