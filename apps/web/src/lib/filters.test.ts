import { describe, expect, it } from "vitest";
import { parseFilters } from "./filters";
import { formatMoney, todayInBaku } from "./format";

const today = "2026-12-10";

describe("parseFilters", () => {
  it("düzgün dəyərləri saxlayır", () => {
    expect(parseFilters({ category: "LOUNGE", guests: "40", date: today }, today)).toMatchObject({
      category: "LOUNGE", guests: 40, date: today,
    });
  });
  it.each(["0", "-5", "1.5", "abc", "1000000"])("yararsız qonaq sayını atır: %s", (guests) => {
    expect(parseFilters({ guests }, today).guests).toBeUndefined();
  });
  it.each(["2026-12-09", "2027-02-30", "sabah"])("yararsız tarixi atır: %s", (date) => {
    expect(parseFilters({ date }, today).date).toBeUndefined();
  });
  it("naməlum kateqoriyanı atır", () => {
    expect(parseFilters({ category: "toString" }, today).category).toBeUndefined();
  });
});

describe("format", () => {
  it("qəpiyi manata çevirir", () => expect(formatMoney(1250)).toBe("12.50 ₼"));
  it("Bakı tarixini verir", () => expect(todayInBaku(new Date("2026-12-09T21:00:00Z"))).toBe("2026-12-10"));
});
