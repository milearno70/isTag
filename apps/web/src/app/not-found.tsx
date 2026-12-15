"use client";

import Link from "next/link";
import { useApp } from "@/components/AppProvider";
import { pickLang } from "@/lib/i18n";

export default function NotFound() {
  const { lang } = useApp();

  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <span className="inline-block rounded-full bg-[#EEF3FC] px-3 py-1 text-xs font-bold text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
          404
        </span>
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, {
            az: "Səhifə tapılmadı",
            en: "Page not found",
            ru: "Страница не найдена",
          })}
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {pickLang(lang, {
            az: "Axtardığınız səhifə və ya məkan mövcud deyil.",
            en: "The page or venue you are looking for does not exist.",
            ru: "Запрашиваемая страница или площадка не найдена.",
          })}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link
            href="/venues"
            className="rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, {
              az: "Məkanlara qayıt",
              en: "Explore venues",
              ru: "К площадкам",
            })}
          </Link>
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
