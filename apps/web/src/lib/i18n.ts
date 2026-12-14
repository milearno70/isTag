export type Lang = "az" | "en" | "ru";

export function pickLang<T>(lang: Lang, copy: { az: T; en: T; ru: T }): T {
  return copy[lang];
}

export const LANG_OPTIONS: { code: Lang; short: string; label: string }[] = [
  { code: "az", short: "AZ", label: "Azərbaycan" },
  { code: "en", short: "EN", label: "English" },
  { code: "ru", short: "RU", label: "Русский" },
];
