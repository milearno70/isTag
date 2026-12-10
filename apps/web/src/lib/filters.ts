import type { VenueQuery } from "./api/server";
import { findDistrict } from "./districts";
import { categoryLabels, todayInBaku } from "./format";
import { getDateValidationMessage, getGuestsValidationMessage } from "./search-validation";

export type SearchParams = Record<string, string | string[] | undefined>;
export type FilterValidationErrors = { date?: string; guests?: string };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const positiveInt = (v: string | undefined) => (v && /^[1-9]\d{0,4}$/.test(v) ? Number(v) : undefined);

export function getFilterValidationErrors(
  params: SearchParams,
  today = todayInBaku(),
): FilterValidationErrors {
  const date = one(params.date);
  const guests = one(params.guests);
  return {
    date: date ? getDateValidationMessage(date, today) : undefined,
    guests: guests ? getGuestsValidationMessage(guests) : undefined,
  };
}

/** URL parametrləri istifadəçidən gəlir: yararsız dəyərlər API sorğusuna daxil edilmir. */
export function parseFilters(params: SearchParams, today = todayInBaku()): VenueQuery {
  const category = one(params.category);
  const district = one(params.district);
  const date = one(params.date);
  const guests = one(params.guests);
  const validationErrors = getFilterValidationErrors(params, today);
  return {
    category: category && Object.hasOwn(categoryLabels, category) ? (category as VenueQuery["category"]) : undefined,
    district: findDistrict(district),
    date: date && !validationErrors.date ? date : undefined,
    guests: guests && !validationErrors.guests ? Number(guests) : undefined,
    page: positiveInt(one(params.page)),
  };
}

export function getUnknownDistrict(params: SearchParams): string | undefined {
  const district = one(params.district);
  return district && !findDistrict(district) ? district : undefined;
}
