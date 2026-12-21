import { describe, expect, it } from "vitest";
import { countAvailableTables } from "./tableAvailability";

const at = (value: string) => new Date(`2026-12-21T${value}:00+04:00`);

describe("countAvailableTables", () => {
  it("excludes a table when an active reservation overlaps the requested interval", () => {
    const tables = [
      { reservations: [{ startsAt: at("18:30"), endsAt: at("19:30") }] },
      { reservations: [] },
      { reservations: [{ startsAt: at("20:00"), endsAt: at("21:00") }] },
    ];

    expect(countAvailableTables(tables, at("19:00"), at("20:00"))).toBe(2);
  });

  it("treats adjacent half-open intervals as available", () => {
    const tables = [
      { reservations: [{ startsAt: at("18:00"), endsAt: at("19:00") }] },
      { reservations: [{ startsAt: at("20:00"), endsAt: at("21:00") }] },
    ];

    expect(countAvailableTables(tables, at("19:00"), at("20:00"))).toBe(2);
  });

  it("returns zero when every eligible table is occupied", () => {
    const tables = [
      { reservations: [{ startsAt: at("18:00"), endsAt: at("20:00") }] },
      { reservations: [{ startsAt: at("19:30"), endsAt: at("21:00") }] },
    ];

    expect(countAvailableTables(tables, at("19:00"), at("20:00"))).toBe(0);
  });

  it("returns all eligible tables when no reservations overlap", () => {
    const tables = [{ reservations: [] }, { reservations: [] }];

    expect(countAvailableTables(tables, at("19:00"), at("20:00"))).toBe(2);
  });


  it("reserves the configured turnover buffer after an existing reservation", () => {
    const tables = [{
      reservations: [{
        startsAt: at("18:00"),
        endsAt: at("19:00"),
        blockedUntil: at("19:30"),
      }],
    }];
    expect(countAvailableTables(tables, at("19:15"), at("20:15"))).toBe(0);
    expect(countAvailableTables(tables, at("19:30"), at("20:30"))).toBe(1);
  });

  it("includes the new booking's own turnover buffer when checking a later reservation", () => {
    const tables = [{
      reservations: [{ startsAt: at("20:00"), endsAt: at("21:00"), blockedUntil: at("21:00") }],
    }];
    expect(countAvailableTables(tables, at("19:00"), at("19:50"), 15)).toBe(0);
    expect(countAvailableTables(tables, at("19:00"), at("19:45"), 15)).toBe(1);
  });

});
