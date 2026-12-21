export type ReservationInterval = {
  startsAt: Date;
  endsAt: Date;
};

export type TableAvailabilityRecord = {
  reservations: ReservationInterval[];
};

/**
 * Counts eligible tables with no active reservation overlapping [startsAt, endsAt).
 * PostgreSQL remains the authoritative booking constraint; this is a read-only
 * availability projection for a requested date/time slot.
 */
export function countAvailableTables(
  tables: readonly TableAvailabilityRecord[],
  startsAt: Date,
  endsAt: Date,
): number {
  return tables.reduce((available, table) => {
    const occupied = table.reservations.some(
      (reservation) => reservation.startsAt < endsAt && reservation.endsAt > startsAt,
    );
    return available + (occupied ? 0 : 1);
  }, 0);
}
