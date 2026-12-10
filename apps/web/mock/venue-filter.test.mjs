import { describe, expect, it } from "vitest";
import { filterVenues } from "./venue-filter.mjs";

const venues = [
  { id: "available", category: "LOUNGE", district: "Yasamal", maxCapacity: 60 },
  { id: "unavailable", category: "RESTAURANT", district: "Səbail", maxCapacity: 150 },
];
const unavailableDates = new Map([
  ["unavailable", new Set(["2026-12-20"])],
]);

describe("mock venue date filtering", () => {
  it("does not filter by date when no date is provided", () => {
    expect(filterVenues(venues, {}, unavailableDates)).toEqual(venues);
  });

  it("excludes venues unavailable on the requested date", () => {
    expect(filterVenues(venues, { date: "2026-12-20" }, unavailableDates)).toEqual([venues[0]]);
  });

  it("includes venues on dates when they are available", () => {
    expect(filterVenues(venues, { date: "2026-12-21" }, unavailableDates)).toEqual(venues);
  });
});
