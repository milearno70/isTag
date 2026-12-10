import type { VenueQuery } from "./api/server";
import { findDistrict } from "./districts";
import { categoryLabels, todayInBaku } from "./format";

export type SearchParams = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const positiveInt = (v: string | undefined) => (v && /^[1-9]\d{0,4}$/.test(v) ? Number(v) : undefined);
const isDate = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** URL parametrləri istifadəçidən gəlir: yararsız dəyərlər atılır. */
export function parseFilters(params: SearchParams, today = todayInBaku()): VenueQuery {
  const category = one(params.category);
  const district = one(params.district);
  const date = one(params.date);
  return {
    category: category && Object.hasOwn(categoryLabels, category) ? (category as VenueQuery["category"]) : undefined,
    district: findDistrict(district),
    date: date && isDate(date) && date >= today ? date : undefined,
    guests: positiveInt(one(params.guests)),
    page: positiveInt(one(params.page)),
  };
}

export function getUnknownDistrict(params: SearchParams): string | undefined {
  const district = one(params.district);
  return district && !findDistrict(district) ? district : undefined;
}
