ALTER TABLE "table_reservations"
  ADD COLUMN "blocked_until" TIMESTAMPTZ(3);

-- Existing reservations keep their original end boundary. New reservations receive
-- a venue-specific cleaning/turnover extension through the trigger below.
UPDATE "table_reservations"
SET "blocked_until" = "ends_at";

CREATE FUNCTION istag_set_table_reservation_blocked_until() RETURNS trigger
LANGUAGE plpgsql SET timezone = 'UTC' AS $$
DECLARE buffer_minutes INTEGER;
BEGIN
  SELECT "turnover_buffer_minutes"
    INTO buffer_minutes
    FROM "table_reservation_policies"
    WHERE "venue_id" = NEW."venue_id";

  NEW."blocked_until" := NEW."ends_at" + make_interval(mins => COALESCE(buffer_minutes, 0));
  RETURN NEW;
END;
$$;

CREATE TRIGGER "table_reservations_blocked_until_trigger"
BEFORE INSERT OR UPDATE OF "venue_id", "ends_at"
ON "table_reservations"
FOR EACH ROW
EXECUTE FUNCTION istag_set_table_reservation_blocked_until();

ALTER TABLE "table_reservations"
  ALTER COLUMN "blocked_until" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "blocked_until" SET NOT NULL;

ALTER TABLE "table_reservations"
  DROP CONSTRAINT "table_reservations_no_overlap";

ALTER TABLE "table_reservations"
  ADD CONSTRAINT "table_reservations_no_overlap"
  EXCLUDE USING gist (
    "table_id" WITH =,
    tstzrange("starts_at", "blocked_until", '[)') WITH &&
  ) WHERE ("status" IN ('HELD', 'CONFIRMED', 'SEATED'));

CREATE INDEX "table_reservations_blocked_until_idx"
  ON "table_reservations"("venue_id", "blocked_until", "status");
