-- Prevent concurrent duplicate active waitlist requests without deleting history.
-- If pre-existing duplicate active entries exist, stop and require an explicit operator
-- resolution rather than silently cancelling or deleting customer records.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "waitlist_entries"
    WHERE "status" IN ('WAITING', 'OFFERED')
    GROUP BY "user_id", "venue_id", "reservation_date", "requested_start", "requested_end", "party_size"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate active waitlist entries exist; resolve them before applying waitlist_active_request_unique.';
  END IF;
END $$;

CREATE UNIQUE INDEX "waitlist_active_request_unique"
  ON "waitlist_entries" (
    "user_id",
    "venue_id",
    "reservation_date",
    "requested_start",
    "requested_end",
    "party_size"
  )
  WHERE "status" IN ('WAITING', 'OFFERED');
