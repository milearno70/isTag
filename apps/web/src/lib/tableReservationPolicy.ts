export type TableReservationPolicyValues = {
  defaultDurationMinutes: number;
  minimumDurationMinutes: number;
  maximumDurationMinutes: number;
  noShowGraceMinutes: number;
  customerCancellationCutoffMinutes: number;
  turnoverBufferMinutes: number;
};

export const DEFAULT_TABLE_RESERVATION_POLICY: TableReservationPolicyValues = {
  defaultDurationMinutes: 120,
  minimumDurationMinutes: 60,
  maximumDurationMinutes: 240,
  noShowGraceMinutes: 15,
  customerCancellationCutoffMinutes: 60,
  turnoverBufferMinutes: 0,
};

export function isTableReservationDurationAllowed(
  durationMinutes: number,
  policy: Pick<TableReservationPolicyValues, "minimumDurationMinutes" | "maximumDurationMinutes">,
): boolean {
  return Number.isInteger(durationMinutes) &&
    durationMinutes % 30 === 0 &&
    durationMinutes >= policy.minimumDurationMinutes &&
    durationMinutes <= policy.maximumDurationMinutes;
}

export function getNoShowEligibleAt(startsAt: Date, graceMinutes: number): Date {
  return new Date(startsAt.getTime() + graceMinutes * 60_000);
}

export function isCustomerCancellationWindowClosed(
  startsAt: Date,
  now: Date,
  cutoffMinutes: number,
): boolean {
  return now.getTime() >= startsAt.getTime() - cutoffMinutes * 60_000;
}
