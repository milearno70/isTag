import { describe, expect, it } from "vitest";
import { deriveRepeatCustomerMetrics, deriveTableReservationMetrics, selectPeakReservationHour } from "./partnerAnalyticsMetrics";

describe("partner analytics metric definitions", () => {
  it("uses all confirmed-or-later reservations as the cancellation and no-show denominator", () => {
    expect(deriveTableReservationMetrics({ HELD: 8, CONFIRMED: 2, SEATED: 1, COMPLETED: 2, CANCELLED: 2, NO_SHOW: 1, EXPIRED: 6 })).toEqual({
      operationalTableReservations: 8,
      terminalTableReservations: 5,
      cancellationRate: 0.25,
      noShowRate: 0.125,
    });
  });
  it("returns null rates when the period has no confirmed-or-later reservations", () => {
    expect(deriveTableReservationMetrics({ HELD: 3, EXPIRED: 2 })).toEqual({ operationalTableReservations: 0, terminalTableReservations: 0, cancellationRate: null, noShowRate: null });
  });
  it("counts repeat customers only among identified customers with completed reservations", () => {
    expect(deriveRepeatCustomerMetrics([
      { userId: "customer-1", completedCount: 3 },
      { userId: "customer-2", completedCount: 1 },
      { userId: null, completedCount: 8 },
    ])).toEqual({ identifiedCompletedCustomers: 2, repeatCustomers: 1, repeatCustomerRate: 0.5 });
  });
  it("selects the busiest venue-local hour and breaks ties toward the earlier hour", () => {
    expect(selectPeakReservationHour([{ hour: 20, count: 4 }, { hour: 18, count: 2 }, { hour: 19, count: 4 }])).toEqual({ hour: 19, count: 4 });
    expect(selectPeakReservationHour([])).toBeNull();
  });
});
