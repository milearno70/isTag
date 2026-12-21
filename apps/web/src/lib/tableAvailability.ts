export type ReservationInterval = {
  startsAt: Date;
  endsAt: Date;
  blockedUntil?: Date;
};

export type TableAvailabilityRecord = {
  reservations: ReservationInterval[];
};

/**
 * Counts eligible tables with no active reservation overlapping the requested interval.
 * Persisted blockedUntil includes the previous booking turnover; the candidate interval
 * includes its own configured turnover buffer. PostgreSQL remains authoritative.
 */
export function countAvailableTables(
  tables: readonly TableAvailabilityRecord[],
  startsAt: Date,
  endsAt: Date,
  turnoverBufferMinutes = 0,
): number {
  const candidateBlockedUntil = new Date(endsAt.getTime() + turnoverBufferMinutes * 60_000);
  return tables.reduce((available, table) => {
    const occupied = table.reservations.some(
      (reservation) => reservation.startsAt < candidateBlockedUntil && (reservation.blockedUntil ?? reservation.endsAt) > startsAt,
    );
    return available + (occupied ? 0 : 1);
  }, 0);
}
