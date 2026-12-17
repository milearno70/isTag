CREATE TABLE "cancellation_policies" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "venue_id" UUID NOT NULL UNIQUE REFERENCES "venues"("id") ON DELETE CASCADE,
  "free_cancellation_days" INTEGER NOT NULL DEFAULT 7,
  "refund_before_deadline_pct" INTEGER NOT NULL DEFAULT 100,
  "refund_after_deadline_pct" INTEGER NOT NULL DEFAULT 0,
  "no_show_refund_pct" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "cancellation_policies_days_check" CHECK ("free_cancellation_days" BETWEEN 0 AND 365),
  CONSTRAINT "cancellation_policies_refund_pct_check" CHECK (
    "refund_before_deadline_pct" BETWEEN 0 AND 100 AND
    "refund_after_deadline_pct" BETWEEN 0 AND 100 AND
    "no_show_refund_pct" BETWEEN 0 AND 100
  )
);
