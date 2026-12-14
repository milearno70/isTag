"use client";

import Link from "next/link";
import { useApp } from "@/components/AppProvider";
import { pickLang } from "@/lib/i18n";

export function LiveMapHeader() {
  const { lang } = useApp();

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          {pickLang(lang, { az: "Ana səhifə", en: "Home", ru: "Главная" })}
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">
          {pickLang(lang, { az: "Canlı Xəritə", en: "Live Map", ru: "Карта" })}
        </span>
      </nav>

      <header className="mt-5 space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
          {pickLang(lang, {
            az: "YAXINLIQDA KƏŞF ET",
            en: "DISCOVER NEARBY",
            ru: "РЯДОМ С ВАМИ",
          })}
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {pickLang(lang, { az: "Canlı Xəritə", en: "Live Map", ru: "Интерактивная карта" })}
        </h1>
        <p className="text-xs text-slate-500 sm:text-sm dark:text-slate-400">
          {pickLang(lang, {
            az: "Növbəti tədbirinizi sizə ən yaxın ünvanda tapın.",
            en: "Find your next celebration, closer to you.",
            ru: "Найдите идеальную площадку для торжества поблизости.",
          })}
        </p>
      </header>
    </>
  );
}
