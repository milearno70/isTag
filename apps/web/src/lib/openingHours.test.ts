import { describe, expect, it } from "vitest";
import { addCalendarDays, isWithinOpeningHours, localDateTimeToUtc, localDateInTimeZone, openingIntervalMinutes } from "./openingHours";
describe("venue-local opening hours", () => {
  it("treats earlier close as next-day close", () => expect(openingIntervalMinutes("18:00", "02:00")).toEqual({ open: 1080, close: 1560 }));
  it("accepts a reservation crossing local midnight", () => {
    const start = localDateTimeToUtc("2026-12-21", "23:00", "Asia/Baku")!;
    const end = localDateTimeToUtc("2026-12-22", "01:00", "Asia/Baku")!;
    expect(isWithinOpeningHours("2026-12-21", start, end, "18:00", "02:00", "Asia/Baku")).toBe(true);
  });
  it("rejects an end after overnight close", () => {
    const start = localDateTimeToUtc("2026-12-21", "23:30", "Asia/Baku")!;
    const end = localDateTimeToUtc("2026-12-22", "02:30", "Asia/Baku")!;
    expect(isWithinOpeningHours("2026-12-21", start, end, "18:00", "02:00", "Asia/Baku")).toBe(false);
  });
  it("accepts the after-midnight tail of the previous day schedule", () => {
    const start = localDateTimeToUtc("2026-12-22", "01:00", "Asia/Baku")!;
    const end = localDateTimeToUtc("2026-12-22", "02:00", "Asia/Baku")!;
    expect(isWithinOpeningHours("2026-12-22", start, end, "18:00", "02:00", "Asia/Baku", -1)).toBe(true);
    expect(isWithinOpeningHours("2026-12-22", start, end, "18:00", "02:00", "Asia/Baku")).toBe(false);
  });
  it("converts Baku wall time with IANA timezone", () => {
    const value = localDateTimeToUtc("2026-12-21", "18:00", "Asia/Baku")!;
    expect(value.toISOString()).toBe("2026-12-21T14:00:00.000Z");
    expect(localDateInTimeZone(value, "Asia/Baku")).toBe("2026-12-21");
  });
  it("rejects nonexistent spring DST wall time", () => expect(localDateTimeToUtc("2026-03-08", "02:30", "America/New_York")).toBeNull());
  it("chooses earlier fall DST occurrence", () => expect(localDateTimeToUtc("2026-11-01", "01:30", "America/New_York")?.toISOString()).toBe("2026-11-01T05:30:00.000Z"));
  it("adds calendar days independent of server timezone", () => expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01"));
});
