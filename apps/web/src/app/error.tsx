"use client";

import Link from "next/link";
import { pickLang } from "@/lib/i18n";
import { useApp } from "@/components/AppProvider";

export default function ErrorPage() {
  const { lang } = useApp();

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center sm:px-6">
      <div
        role="alert"
        className="rounded-2xl border border-rose-200 bg-white p-8 shadow-xs dark:border-rose-900/60 dark:bg-slate-900"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
          {pickLang(lang, { az: "XƏTA BAŞ VERDİ", en: "SOMETHING WENT WRONG", ru: "ПРОИЗОШЛА ОШИБКА" })}
        </p>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, {
            az: "Məlumatı yükləmək mümkün olmadı",
            en: "Unable to load this page",
            ru: "Не удалось загрузить данные",
          })}
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {pickLang(lang, {
            az: "Zəhmət olmasa səhifəni yeniləyin və ya kataloqa qayıdın.",
            en: "Please try refreshing the page or return to our venue catalog.",
            ru: "Пожалуйста, обновите страницу или вернитесь в каталог площадок.",
          })}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, { az: "Yenidən cəhd et", en: "Try again", ru: "Попробовать снова" })}
          </button>
          <Link
            href="/venues"
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {pickLang(lang, { az: "Məkanlara qayıt", en: "Back to venues", ru: "К площадкам" })}
          </Link>
        </div>
      </div>
    </div>
  );
}
