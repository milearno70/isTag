import type { components } from "@/lib/api/schema";

export type Venue = components["schemas"]["Venue"];
export type Availability = components["schemas"]["Availability"];
export type Menu = components["schemas"]["Menu"];
export type Dish = components["schemas"]["Dish"];
export type MenuPackage = components["schemas"]["MenuPackage"];
export type Reservation = components["schemas"]["Reservation"];

export const STATUS_BADGE: Record<Reservation["status"], string> = {
  HELD: "bg-amber-50 text-amber-800 border-amber-200",
  CONFIRMED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  COMPLETED: "bg-slate-100 text-slate-700 border-slate-200",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
  EXPIRED: "bg-slate-100 text-slate-500 border-slate-200",
};

export function formatMonthRange(year: number, monthIndex: number) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const last = new Date(Date.UTC(year, monthIndex + 1, 0));
  return {
    from: first.toISOString().slice(0, 10),
    to: last.toISOString().slice(0, 10),
    daysInMonth: last.getUTCDate(),
    leadingEmpty: (first.getUTCDay() + 6) % 7, // Monday-first
  };
}
