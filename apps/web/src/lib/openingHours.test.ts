import { describe, expect, it } from "vitest";
import { addCalendarDays, isWithinOpeningHours, localDateTimeToUtc, localDateInTimeZone, localDayBounds, openingIntervalMinutes, fitsOpeningSchedule } from "./openingHours";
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


describe("opening-hours boundary and calendar semantics", () => {
  it("accepts a reservation ending exactly at the overnight closing time", () => {
    const start = localDateTimeToUtc("2026-12-21", "23:00", "Asia/Baku")!;
    const end = localDateTimeToUtc("2026-12-22", "02:00", "Asia/Baku")!;
    expect(isWithinOpeningHours("2026-12-21", start, end, "18:00", "02:00", "Asia/Baku")).toBe(true);
  });

  it("rejects a reservation starting before the opening time", () => {
    const start = localDateTimeToUtc("2026-12-21", "17:30", "Asia/Baku")!;
    const end = localDateTimeToUtc("2026-12-21", "18:30", "Asia/Baku")!;
    expect(isWithinOpeningHours("2026-12-21", start, end, "18:00", "23:00", "Asia/Baku")).toBe(false);
  });

  it("rejects invalid wall-clock values and invalid calendar dates", () => {
    expect(localDateTimeToUtc("2026-02-31", "18:00", "Asia/Baku")).toBeNull();
    expect(localDateTimeToUtc("2026-12-21", "24:00", "Asia/Baku")).toBeNull();
    expect(openingIntervalMinutes("25:00", "02:00")).toBeNull();
    expect(openingIntervalMinutes("18:00", "18:00")).toBeNull();
  });

  it("uses 23-hour and 25-hour local calendar days across DST transitions", () => {
    const spring = localDayBounds("2026-03-08", "America/New_York")!;
    const autumn = localDayBounds("2026-11-01", "America/New_York")!;
    expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * 60 * 60 * 1000);
    expect(autumn.end.getTime() - autumn.start.getTime()).toBe(25 * 60 * 60 * 1000);
  });
});

describe("yesterday's overnight hours", () => {
  const start = localDateTimeToUtc("2026-12-22", "01:00", "Asia/Baku")!;
  const end = localDateTimeToUtc("2026-12-22", "02:00", "Asia/Baku")!;
  const overnight = { isClosed: false, opensAt: "18:00", closesAt: "02:00" };
  it("still apply when today has special hours", () => {
    const special = { isClosed: false, opensAt: "12:00", closesAt: "22:00" };
    expect(fitsOpeningSchedule("2026-12-22", start, end, special, overnight, "Asia/Baku")).toBe(true);
    expect(fitsOpeningSchedule("2026-12-22", start, end, { isClosed: true, opensAt: null, closesAt: null }, overnight, "Asia/Baku")).toBe(true);
  });
  it("do not apply when yesterday was closed", () => {
    expect(fitsOpeningSchedule("2026-12-22", start, end, null, { ...overnight, isClosed: true }, "Asia/Baku")).toBe(false);
  });
});
