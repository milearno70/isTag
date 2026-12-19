-- Additive schema foundation for Tabelog-style restaurant table booking and customer engagement.
-- Existing event/hall bookings remain unchanged.

CREATE TYPE "TableReservationStatus" AS ENUM
  ('HELD', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW');
CREATE TYPE "WaitlistStatus" AS ENUM
  ('WAITING', 'OFFERED', 'ACCEPTED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "NotificationType" AS ENUM
  ('BOOKING_UPDATE', 'PAYMENT_UPDATE', 'WAITLIST_OFFER', 'REVIEW_REMINDER', 'LOYALTY_UPDATE', 'SYSTEM');
CREATE TYPE "LoyaltyTransactionType" AS ENUM ('EARN', 'REDEEM', 'ADJUST');

CREATE TABLE "restaurant_tables" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "venue_id" UUID NOT NULL REFERENCES "venues"("id") ON DELETE CASCADE,
  "name" VARCHAR(100) NOT NULL,
  "capacity" INTEGER NOT NULL,
  "min_capacity" INTEGER NOT NULL DEFAULT 1,
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "area" VARCHAR(100),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "restaurant_tables_capacity_check" CHECK ("min_capacity" >= 1 AND "capacity" >= "min_capacity"),
  CONSTRAINT "restaurant_tables_venue_name_key" UNIQUE ("venue_id", "name")
);
CREATE INDEX "restaurant_tables_venue_active_capacity_idx"
  ON "restaurant_tables"("venue_id", "is_active", "capacity");

CREATE TABLE "opening_hours" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "venue_id" UUID NOT NULL REFERENCES "venues"("id") ON DELETE CASCADE,
  "weekday" INTEGER NOT NULL,
  "opens_at" VARCHAR(5),
  "closes_at" VARCHAR(5),
  "is_closed" BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT "opening_hours_weekday_check" CHECK ("weekday" BETWEEN 0 AND 6),
  CONSTRAINT "opening_hours_time_check" CHECK (
    ("is_closed" = TRUE) OR
    ("opens_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "closes_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  ),
  CONSTRAINT "opening_hours_venue_weekday_key" UNIQUE ("venue_id", "weekday")
);
CREATE INDEX "opening_hours_venue_id_idx" ON "opening_hours"("venue_id");

CREATE TABLE "special_opening_hours" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "venue_id" UUID NOT NULL REFERENCES "venues"("id") ON DELETE CASCADE,
  "date" DATE NOT NULL,
  "opens_at" VARCHAR(5),
  "closes_at" VARCHAR(5),
  "is_closed" BOOLEAN NOT NULL DEFAULT FALSE,
  "note" VARCHAR(250),
  CONSTRAINT "special_opening_hours_time_check" CHECK (
    ("is_closed" = TRUE) OR
    ("opens_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "closes_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  ),
  CONSTRAINT "special_opening_hours_venue_date_key" UNIQUE ("venue_id", "date")
);
CREATE INDEX "special_opening_hours_venue_date_idx" ON "special_opening_hours"("venue_id", "date");

CREATE TABLE "table_reservations" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "booking_code" VARCHAR(32) NOT NULL UNIQUE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "venue_id" UUID NOT NULL REFERENCES "venues"("id") ON DELETE RESTRICT,
  "table_id" UUID NOT NULL REFERENCES "restaurant_tables"("id") ON DELETE RESTRICT,
  "reservation_date" DATE NOT NULL,
  "starts_at" TIMESTAMPTZ(3) NOT NULL,
  "ends_at" TIMESTAMPTZ(3) NOT NULL,
  "party_size" INTEGER NOT NULL,
  "status" "TableReservationStatus" NOT NULL DEFAULT 'HELD',
  "idempotency_key" VARCHAR(128) UNIQUE,
  "expires_at" TIMESTAMPTZ(3),
  "customer_note" VARCHAR(1000),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "table_reservations_time_check" CHECK ("ends_at" > "starts_at"),
  CONSTRAINT "table_reservations_party_size_check" CHECK ("party_size" > 0)
);
CREATE INDEX "table_reservations_venue_date_status_idx"
  ON "table_reservations"("venue_id", "reservation_date", "status");
CREATE INDEX "table_reservations_table_time_status_idx"
  ON "table_reservations"("table_id", "starts_at", "ends_at", "status");
CREATE INDEX "table_reservations_user_created_idx"
  ON "table_reservations"("user_id", "created_at");

-- Prevent double booking at the database layer, including concurrent requests.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "table_reservations"
  ADD CONSTRAINT "table_reservations_no_overlap"
  EXCLUDE USING gist (
    "table_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  ) WHERE ("status" IN ('HELD', 'CONFIRMED', 'SEATED'));

-- A table must belong to the selected venue and fit the party size.
CREATE FUNCTION istag_guard_table_reservation() RETURNS trigger
LANGUAGE plpgsql SET timezone = 'UTC' AS $$
DECLARE table_venue UUID; table_capacity INTEGER; table_min INTEGER; table_active BOOLEAN;
BEGIN
  SELECT "venue_id", "capacity", "min_capacity", "is_active"
    INTO table_venue, table_capacity, table_min, table_active
    FROM "restaurant_tables" WHERE "id" = NEW."table_id" FOR UPDATE;
  IF NOT FOUND OR table_venue <> NEW."venue_id" THEN
    RAISE EXCEPTION 'Masa seçilmiş restorana aid deyil' USING ERRCODE = '23514';
  END IF;
  IF NOT table_active OR NEW."party_size" < table_min OR NEW."party_size" > table_capacity THEN
    RAISE EXCEPTION 'Masa qonaq sayı üçün uyğun deyil' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "table_reservations_guard_trigger"
  BEFORE INSERT OR UPDATE OF "venue_id", "table_id", "party_size"
  ON "table_reservations" FOR EACH ROW EXECUTE FUNCTION istag_guard_table_reservation();

CREATE TABLE "favorites" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "venue_id" UUID NOT NULL REFERENCES "venues"("id") ON DELETE CASCADE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "favorites_user_venue_key" UNIQUE ("user_id", "venue_id")
);
CREATE INDEX "favorites_venue_created_idx" ON "favorites"("venue_id", "created_at");

CREATE TABLE "notifications" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type" "NotificationType" NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "body" VARCHAR(1000) NOT NULL,
  "data" JSONB,
  "read_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);
CREATE INDEX "notifications_user_read_created_idx"
  ON "notifications"("user_id", "read_at", "created_at" DESC);

CREATE TABLE "waitlist_entries" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "venue_id" UUID NOT NULL REFERENCES "venues"("id") ON DELETE CASCADE,
  "offered_table_id" UUID REFERENCES "restaurant_tables"("id") ON DELETE SET NULL,
  "reservation_date" DATE NOT NULL,
  "requested_start" TIMESTAMPTZ(3) NOT NULL,
  "requested_end" TIMESTAMPTZ(3) NOT NULL,
  "party_size" INTEGER NOT NULL,
  "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
  "offer_expires_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "waitlist_entries_time_check" CHECK ("requested_end" > "requested_start"),
  CONSTRAINT "waitlist_entries_party_size_check" CHECK ("party_size" > 0)
);
CREATE INDEX "waitlist_entries_venue_date_status_created_idx"
  ON "waitlist_entries"("venue_id", "reservation_date", "status", "created_at");
CREATE INDEX "waitlist_entries_user_status_idx" ON "waitlist_entries"("user_id", "status");

CREATE TABLE "loyalty_accounts" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
  "points_balance" INTEGER NOT NULL DEFAULT 0,
  "lifetime_points" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "loyalty_accounts_points_check" CHECK ("points_balance" >= 0 AND "lifetime_points" >= 0)
);

CREATE TABLE "loyalty_transactions" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "account_id" UUID NOT NULL REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE,
  "booking_id" UUID,
  "type" "LoyaltyTransactionType" NOT NULL,
  "points" INTEGER NOT NULL,
  "idempotency_key" VARCHAR(128) NOT NULL UNIQUE,
  "description" VARCHAR(250),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "loyalty_transactions_points_check" CHECK ("points" <> 0)
);
CREATE INDEX "loyalty_transactions_account_created_idx"
  ON "loyalty_transactions"("account_id", "created_at");
CREATE INDEX "loyalty_transactions_booking_id_idx" ON "loyalty_transactions"("booking_id");

CREATE TABLE "qr_check_ins" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "table_reservation_id" UUID NOT NULL UNIQUE REFERENCES "table_reservations"("id") ON DELETE CASCADE,
  "checked_in_by_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "token_hash" VARCHAR(64) NOT NULL UNIQUE,
  "checked_in_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);
CREATE INDEX "qr_check_ins_checked_in_at_idx" ON "qr_check_ins"("checked_in_at");
