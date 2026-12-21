CREATE TABLE "table_reservation_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "venue_id" UUID NOT NULL,
  "default_duration_minutes" INTEGER NOT NULL DEFAULT 120,
  "minimum_duration_minutes" INTEGER NOT NULL DEFAULT 60,
  "maximum_duration_minutes" INTEGER NOT NULL DEFAULT 240,
  "no_show_grace_minutes" INTEGER NOT NULL DEFAULT 15,
  "customer_cancellation_cutoff_minutes" INTEGER NOT NULL DEFAULT 60,
  "turnover_buffer_minutes" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "table_reservation_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "table_reservation_policies_venue_fkey"
    FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "table_reservation_policies_default_duration_check"
    CHECK ("default_duration_minutes" BETWEEN 60 AND 240 AND "default_duration_minutes" % 30 = 0),
  CONSTRAINT "table_reservation_policies_duration_range_check"
    CHECK (
      "minimum_duration_minutes" BETWEEN 60 AND 240 AND "minimum_duration_minutes" % 30 = 0 AND
      "maximum_duration_minutes" BETWEEN "minimum_duration_minutes" AND 240 AND "maximum_duration_minutes" % 30 = 0 AND
      "default_duration_minutes" BETWEEN "minimum_duration_minutes" AND "maximum_duration_minutes"
    ),
  CONSTRAINT "table_reservation_policies_no_show_grace_check"
    CHECK ("no_show_grace_minutes" BETWEEN 0 AND 240),
  CONSTRAINT "table_reservation_policies_cancellation_cutoff_check"
    CHECK ("customer_cancellation_cutoff_minutes" BETWEEN 0 AND 10080),
  CONSTRAINT "table_reservation_policies_turnover_buffer_check"
    CHECK ("turnover_buffer_minutes" BETWEEN 0 AND 180)
);

CREATE UNIQUE INDEX "table_reservation_policies_venue_id_key"
  ON "table_reservation_policies"("venue_id");
