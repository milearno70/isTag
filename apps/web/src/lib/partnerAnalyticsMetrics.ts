export function deriveTableReservationMetrics(counts: Record<string, number>) {
  const confirmed = counts.CONFIRMED ?? 0;
  const seated = counts.SEATED ?? 0;
  const completed = counts.COMPLETED ?? 0;
  const cancelled = counts.CANCELLED ?? 0;
  const noShow = counts.NO_SHOW ?? 0;
  const operationalTableReservations = confirmed + seated + completed + cancelled + noShow;
  const terminalTableReservations = completed + cancelled + noShow;
  return {
    operationalTableReservations,
    terminalTableReservations,
    cancellationRate: operationalTableReservations ? cancelled / operationalTableReservations : null,
    noShowRate: operationalTableReservations ? noShow / operationalTableReservations : null,
  };
}

export function deriveRepeatCustomerMetrics(groups: Array<{ userId: string | null; completedCount: number }>) {
  const identified = groups.filter((group) => group.userId !== null);
  const repeatCustomers = identified.filter((group) => group.completedCount >= 2).length;
  return {
    identifiedCompletedCustomers: identified.length,
    repeatCustomers,
    repeatCustomerRate: identified.length ? repeatCustomers / identified.length : null,
  };
}

export function selectPeakReservationHour(rows: Array<{ hour: number; count: number }>) {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => b.count - a.count || a.hour - b.hour)[0];
}
