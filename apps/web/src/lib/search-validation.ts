import { z } from "zod";
import { todayInBaku } from "./format";

export function getDateValidationMessage(value: string, today = todayInBaku()) {
  if (!value) return undefined;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || Number.isNaN(Date.parse(value))
    || !new Date(value).toISOString().startsWith(value)
  ) {
    return "Tarixi YYYY-MM-DD formatında düzgün daxil edin.";
  }
  if (value < today) return "Keçmiş tarix seçmək olmaz.";
  return undefined;
}

export function getGuestsValidationMessage(value: string) {
  if (!value) return undefined;
  if (!/^[1-9]\d{0,4}$/.test(value)) {
    return "Qonaq sayı 1–99999 arasında tam ədəd olmalıdır.";
  }
  return undefined;
}

export function createDateSchema(today = todayInBaku()) {
  return z.string().superRefine((value, context) => {
    const message = getDateValidationMessage(value, today);
    if (message) context.addIssue({ code: "custom", message });
  });
}

export const guestsSchema = z.string().superRefine((value, context) => {
  const message = getGuestsValidationMessage(value);
  if (message) context.addIssue({ code: "custom", message });
});
