import { Prisma } from "@/generated/prisma/client";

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


export function buildPeakReservationQuery(venueIds: string[], from?: Date, to?: Date) {
  return Prisma.sql`
    SELECT
      tr."venue_id" AS "venueId",
      EXTRACT(HOUR FROM (tr."starts_at" AT TIME ZONE COALESCE(v."time_zone", 'Asia/Baku')))::int AS "hour",
      COUNT(*)::int AS "count"
    FROM "table_reservations" tr
    INNER JOIN "venues" v ON v."id" = tr."venue_id"
    WHERE tr."venue_id" IN (${Prisma.join(venueIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND tr."status" IN ('CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')
      ${from ? Prisma.sql`AND tr."reservation_date" >= ${from}::date` : Prisma.empty}
      ${to ? Prisma.sql`AND tr."reservation_date" <= ${to}::date` : Prisma.empty}
    GROUP BY tr."venue_id", EXTRACT(HOUR FROM (tr."starts_at" AT TIME ZONE COALESCE(v."time_zone", 'Asia/Baku')))
    ORDER BY tr."venue_id" ASC, COUNT(*) DESC, "hour" ASC
  `;
}
