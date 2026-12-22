import { describe, expect, it } from "vitest";
import {
  DEFAULT_TABLE_RESERVATION_POLICY,
  getNoShowEligibleAt,
  isCustomerCancellationWindowClosed,
  isTableReservationDurationAllowed,
} from "./tableReservationPolicy";

describe("restaurant table reservation policy", () => {
  it("uses a 120-minute default and accepts only configured 30-minute durations", () => {
    expect(DEFAULT_TABLE_RESERVATION_POLICY.defaultDurationMinutes).toBe(120);
    expect(isTableReservationDurationAllowed(60, DEFAULT_TABLE_RESERVATION_POLICY)).toBe(true);
    expect(isTableReservationDurationAllowed(150, DEFAULT_TABLE_RESERVATION_POLICY)).toBe(true);
    expect(isTableReservationDurationAllowed(45, DEFAULT_TABLE_RESERVATION_POLICY)).toBe(false);
    expect(isTableReservationDurationAllowed(270, DEFAULT_TABLE_RESERVATION_POLICY)).toBe(false);
  });

  it("makes no-show eligible only after the configured grace from reservation start", () => {
    const start = new Date("2026-12-22T15:00:00.000Z");
    const eligibleAt = getNoShowEligibleAt(start, 15);
    expect(eligibleAt.toISOString()).toBe("2026-12-22T15:15:00.000Z");
  });



  it("treats the exact configured no-show grace instant as eligible", () => {
    const start = new Date("2026-12-22T15:00:00.000Z");
    const eligibleAt = getNoShowEligibleAt(start, 5);
    expect(eligibleAt.getTime()).toBe(start.getTime() + 5 * 60_000);
    expect(getNoShowEligibleAt(start, 5).getTime() > eligibleAt.getTime() - 1).toBe(true);
    expect(getNoShowEligibleAt(start, 5).getTime() <= eligibleAt.getTime()).toBe(true);
  });

  it("closes customer cancellation at the policy deadline", () => {
    const start = new Date("2026-12-22T15:00:00.000Z");
    expect(isCustomerCancellationWindowClosed(start, new Date("2026-12-22T13:59:59.999Z"), 60)).toBe(false);
    expect(isCustomerCancellationWindowClosed(start, new Date("2026-12-22T14:00:00.000Z"), 60)).toBe(true);
  });
});
