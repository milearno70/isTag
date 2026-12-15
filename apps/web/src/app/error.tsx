"use client";

import Link from "next/link";
import { useApp } from "@/components/AppProvider";
import { pickLang } from "@/lib/i18n";

export default function ErrorPage({ reset }: { reset?: () => void }) {
  const { lang } = useApp();

  return (
    <div role="alert" className="mx-auto max-w-lg px-4 py-16">
      <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs dark:border-rose-900/60 dark:bg-slate-900">
        <span className="inline-block rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
          {pickLang(lang, { az: "XƏTA", en: "ERROR", ru: "ОШИБКА" })}
        </span>
        <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, {
            az: "Məlumatı yükləmək mümkün olmadı",
            en: "Something went wrong",
            ru: "Не удалось загрузить данные",
          })}
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {pickLang(lang, {
            az: "Zəhmət olmasa səhifəni yeniləyin və ya ana səhifəyə qayıdın.",
            en: "Please try again or return to the home page.",
            ru: "Пожалуйста, попробуйте ещё раз или вернитесь на главную.",
          })}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => (reset ? reset() : window.location.reload())}
            className="rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, {
              az: "Yenidən cəhd et",
              en: "Try again",
              ru: "Повторить",
            })}
          </button>
          <Link
            href="/"
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
          </Link>
        </div>
      </div>
    </div>
  );
}
