-- Database integrity hardening for PostgreSQL 16.
-- This migration is additive and safe for existing installations.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- Basic domain validation.
ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_phone_nonempty" CHECK (length(btrim("phone")) > 0),
  ADD CONSTRAINT "chk_users_name_nonempty" CHECK (length(btrim("name")) > 0);

ALTER TABLE "venues"
  ADD CONSTRAINT "chk_venues_commission_rate_range" CHECK ("commission_rate" BETWEEN 0 AND 100),
  ADD CONSTRAINT "chk_venues_rating_average_range" CHECK ("rating_average" BETWEEN 0 AND 5),
  ADD CONSTRAINT "chk_venues_review_count_nonnegative" CHECK ("review_count" >= 0),
  ADD CONSTRAINT "chk_venues_latitude_range" CHECK ("latitude" IS NULL OR "latitude" BETWEEN -90 AND 90),
  ADD CONSTRAINT "chk_venues_longitude_range" CHECK ("longitude" IS NULL OR "longitude" BETWEEN -180 AND 180);

ALTER TABLE "halls"
  ADD CONSTRAINT "chk_halls_capacity_range" CHECK ("min_capacity" >= 1 AND "max_capacity" >= "min_capacity"),
  ADD CONSTRAINT "chk_halls_base_rent_nonnegative" CHECK ("base_rent_fee" >= 0);

ALTER TABLE "menu_items"
  ADD CONSTRAINT "chk_menu_items_discount_range" CHECK ("discount_pct" BETWEEN 0 AND 100),
  ADD CONSTRAINT "chk_menu_items_prices_nonnegative" CHECK (("price_per_person" IS NULL OR "price_per_person" >= 0) AND ("fixed_price" IS NULL OR "fixed_price" >= 0)),
  ADD CONSTRAINT "chk_menu_items_one_price" CHECK (("price_per_person" IS NOT NULL)::int + ("fixed_price" IS NOT NULL)::int = 1);

ALTER TABLE "availability_calendar"
  ADD CONSTRAINT "chk_calendar_discount_range" CHECK ("discount_pct" BETWEEN 0 AND 100);

ALTER TABLE "bookings"
  ADD CONSTRAINT "chk_bookings_guests_positive" CHECK ("guests" >= 1),
  ADD CONSTRAINT "chk_bookings_amounts_nonnegative" CHECK ("base_rent_fee" >= 0 AND "price_per_person" >= 0 AND "total_amount" >= 0 AND "deposit_amount" >= 0),
  ADD CONSTRAINT "chk_bookings_deposit_not_over_total" CHECK ("deposit_amount" <= "total_amount"),
  ADD CONSTRAINT "chk_bookings_discount_range" CHECK ("discount_pct" BETWEEN 0 AND 100);

ALTER TABLE "reviews"
  ADD CONSTRAINT "chk_reviews_overall_score_range" CHECK ("overall_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "chk_reviews_food_score_range" CHECK ("food_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "chk_reviews_service_score_range" CHECK ("service_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "chk_reviews_cleanliness_score_range" CHECK ("cleanliness_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "chk_reviews_value_score_range" CHECK ("value_score" BETWEEN 1 AND 5);

ALTER TABLE "payments"
  ADD CONSTRAINT "chk_payments_amounts_nonnegative" CHECK ("gross_amount" >= 0 AND "commission_amount" >= 0 AND "net_venue_amount" >= 0),
  ADD CONSTRAINT "chk_payments_commission_not_over_gross" CHECK ("commission_amount" <= "gross_amount"),
  ADD CONSTRAINT "chk_payments_net_matches_gross" CHECK ("net_venue_amount" = "gross_amount" - "commission_amount");

ALTER TABLE "refunds"
  ADD CONSTRAINT "chk_refunds_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "chk_refunds_processed_at_consistent" CHECK (("status" = 'PROCESSED') = ("processed_at" IS NOT NULL));

ALTER TABLE "partner_applications"
  ADD CONSTRAINT "chk_partner_applications_capacity_positive" CHECK ("capacity_estimate" IS NULL OR "capacity_estimate" >= 1),
  ADD CONSTRAINT "chk_partner_applications_applicant_nonempty" CHECK (length(btrim("applicant_name")) > 0);

ALTER TABLE "partner_applications"
  ADD CONSTRAINT "partner_applications_reviewed_by_fkey"
  FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Slot ranges make FULL_DAY conflict with both DAY and EVENING while DAY and
-- EVENING remain independently bookable. The column is intentionally hidden
-- from Prisma because it is a PostgreSQL enforcement implementation detail.
ALTER TABLE "bookings"
  ADD COLUMN "slot_range" int4range GENERATED ALWAYS AS (
    CASE "slot"
      WHEN 'FULL_DAY'::"BookingSlot" THEN int4range(0, 2, '[)')
      WHEN 'DAY'::"BookingSlot" THEN int4range(0, 1, '[)')
      WHEN 'EVENING'::"BookingSlot" THEN int4range(1, 2, '[)')
    END
  ) STORED;

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_active_hall_date_slot_excl"
  EXCLUDE USING gist ("hall_id" WITH =, "event_date" WITH =, "slot_range" WITH &&)
  WHERE ("status" IN ('HELD', 'CONFIRMED'));

CREATE INDEX "bookings_active_hall_date_idx"
  ON "bookings" ("hall_id", "event_date")
  WHERE "status" IN ('HELD', 'CONFIRMED');

-- Keep payment/refund relationships internally consistent and prevent a
-- refund from exceeding the payment's gross amount or crossing bookings.
CREATE OR REPLACE FUNCTION istag_validate_refund()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_payment_booking UUID;
  v_paid NUMERIC(12,2);
  v_refunded NUMERIC(12,2);
BEGIN
  SELECT p.booking_id, p.gross_amount
    INTO v_payment_booking, v_paid
    FROM payments p
   WHERE p.id = NEW.payment_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ödəniş tapılmadı' USING ERRCODE = '23503';
  END IF;

  IF v_payment_booking <> NEW.booking_id THEN
    RAISE EXCEPTION 'Refund və payment eyni bron üçün olmalıdır' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(SUM(r.amount), 0)
    INTO v_refunded
    FROM refunds r
   WHERE r.payment_id = NEW.payment_id
     AND r.id <> COALESCE(NEW.id, gen_random_uuid())
     AND r.status IN ('APPROVED', 'PROCESSED');

  IF v_refunded + NEW.amount > v_paid THEN
    RAISE EXCEPTION 'Refund məbləği ödəniş məbləğini aşa bilməz' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "refunds_validate_trigger"
BEFORE INSERT OR UPDATE OF payment_id, booking_id, amount, status ON "refunds"
FOR EACH ROW EXECUTE FUNCTION istag_validate_refund();

-- Reviews may only be created for the reviewer's own completed booking and
-- must point at that booking's venue.
CREATE OR REPLACE FUNCTION istag_validate_review()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_booking_user UUID;
  v_booking_venue UUID;
  v_booking_status "BookingStatus";
BEGIN
  SELECT b.user_id, b.venue_id, b.status
    INTO v_booking_user, v_booking_venue, v_booking_status
    FROM bookings b
   WHERE b.id = NEW.booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bron tapılmadı' USING ERRCODE = '23503';
  END IF;
  IF v_booking_user <> NEW.user_id OR v_booking_venue <> NEW.venue_id OR v_booking_status <> 'COMPLETED' THEN
    RAISE EXCEPTION 'Review yalnız istifadəçinin tamamlanmış öz bronu üçün yaradıla bilər' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "reviews_validate_trigger"
BEFORE INSERT OR UPDATE OF booking_id, user_id, venue_id ON "reviews"
FOR EACH ROW EXECUTE FUNCTION istag_validate_review();

-- Ensure the generated booking/payment functions are available after a fresh
-- install even if the earlier migration was applied to an older PostgreSQL.
CREATE INDEX IF NOT EXISTS "payments_booking_status_idx"
  ON "payments" ("booking_id", "status");
CREATE INDEX IF NOT EXISTS "refunds_payment_status_idx"
  ON "refunds" ("payment_id", "status");
CREATE INDEX IF NOT EXISTS "partner_applications_phone_idx"
  ON "partner_applications" ("phone");
