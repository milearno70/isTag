-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'VENUE_ADMIN', 'VENUE_STAFF', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "VenueCategory" AS ENUM ('WEDDING_HALL', 'RESTAURANT', 'LOUNGE');

-- CreateEnum
CREATE TYPE "VenueStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MenuItemKind" AS ENUM ('MENU_SET', 'EXTRA');

-- CreateEnum
CREATE TYPE "AvailabilityStatus" AS ENUM ('FREE', 'HELD', 'BOOKED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "BookingSlot" AS ENUM ('FULL_DAY', 'DAY', 'EVENING');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('HELD', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'EXPIRED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "phone" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "venue_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venues" (
    "id" UUID NOT NULL,
    "owner_id" UUID,
    "name" VARCHAR(180) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "category" "VenueCategory" NOT NULL,
    "status" "VenueStatus" NOT NULL DEFAULT 'APPROVED',
    "district" VARCHAR(120) NOT NULL,
    "address" VARCHAR(300) NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "cover_url" VARCHAR(500),
    "description" TEXT NOT NULL,
    "rating_average" DECIMAL(3,2) NOT NULL DEFAULT 0,
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "halls" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "min_capacity" INTEGER NOT NULL DEFAULT 1,
    "max_capacity" INTEGER NOT NULL,
    "base_rent_fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "photos" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "halls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_items" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "kind" "MenuItemKind" NOT NULL,
    "price_per_person" DECIMAL(12,2),
    "fixed_price" DECIMAL(12,2),
    "currency" CHAR(3) NOT NULL DEFAULT 'AZN',
    "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "items" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_calendar" (
    "id" UUID NOT NULL,
    "hall_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "slot" "BookingSlot" NOT NULL,
    "status" "AvailabilityStatus" NOT NULL DEFAULT 'FREE',
    "note" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "availability_calendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "booking_code" VARCHAR(32) NOT NULL,
    "user_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "hall_id" UUID NOT NULL,
    "event_date" DATE NOT NULL,
    "slot" "BookingSlot" NOT NULL,
    "guests" INTEGER NOT NULL,
    "base_rent_fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "price_per_person" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "deposit_amount" DECIMAL(12,2) NOT NULL,
    "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'AZN',
    "status" "BookingStatus" NOT NULL DEFAULT 'HELD',
    "idempotency_key" VARCHAR(128),
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "overall_score" INTEGER NOT NULL,
    "food_score" INTEGER NOT NULL,
    "service_score" INTEGER NOT NULL,
    "cleanliness_score" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_venue_id_idx" ON "users"("venue_id");

-- CreateIndex
CREATE UNIQUE INDEX "venues_slug_key" ON "venues"("slug");

-- CreateIndex
CREATE INDEX "venues_status_category_idx" ON "venues"("status", "category");

-- CreateIndex
CREATE INDEX "venues_district_idx" ON "venues"("district");

-- CreateIndex
CREATE INDEX "venues_owner_id_idx" ON "venues"("owner_id");

-- CreateIndex
CREATE INDEX "halls_venue_id_max_capacity_idx" ON "halls"("venue_id", "max_capacity");

-- CreateIndex
CREATE UNIQUE INDEX "halls_venue_id_name_key" ON "halls"("venue_id", "name");

-- CreateIndex
CREATE INDEX "menu_items_venue_id_kind_active_idx" ON "menu_items"("venue_id", "kind", "active");

-- CreateIndex
CREATE UNIQUE INDEX "menu_items_venue_id_name_key" ON "menu_items"("venue_id", "name");

-- CreateIndex
CREATE INDEX "availability_calendar_hall_id_date_status_idx" ON "availability_calendar"("hall_id", "date", "status");

-- CreateIndex
CREATE INDEX "availability_calendar_date_status_idx" ON "availability_calendar"("date", "status");

-- CreateIndex
CREATE UNIQUE INDEX "availability_calendar_hall_id_date_slot_key" ON "availability_calendar"("hall_id", "date", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_booking_code_key" ON "bookings"("booking_code");

-- CreateIndex
CREATE INDEX "bookings_hall_id_event_date_slot_status_idx" ON "bookings"("hall_id", "event_date", "slot", "status");

-- CreateIndex
CREATE INDEX "bookings_venue_id_event_date_status_idx" ON "bookings"("venue_id", "event_date", "status");

-- CreateIndex
CREATE INDEX "bookings_user_id_created_at_idx" ON "bookings"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_user_id_idempotency_key_key" ON "bookings"("user_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_booking_id_key" ON "reviews"("booking_id");

-- CreateIndex
CREATE INDEX "reviews_venue_id_created_at_idx" ON "reviews"("venue_id", "created_at");

-- CreateIndex
CREATE INDEX "reviews_user_id_created_at_idx" ON "reviews"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venues" ADD CONSTRAINT "venues_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "halls" ADD CONSTRAINT "halls_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_calendar" ADD CONSTRAINT "availability_calendar_hall_id_fkey" FOREIGN KEY ("hall_id") REFERENCES "halls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_hall_id_fkey" FOREIGN KEY ("hall_id") REFERENCES "halls"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Production integrity checks not expressible in the Prisma schema DSL.
ALTER TABLE "venues"
  ADD CONSTRAINT "venues_rating_average_check" CHECK ("rating_average" >= 0 AND "rating_average" <= 5),
  ADD CONSTRAINT "venues_review_count_check" CHECK ("review_count" >= 0);

ALTER TABLE "halls"
  ADD CONSTRAINT "halls_capacity_check" CHECK ("min_capacity" >= 1 AND "max_capacity" >= "min_capacity");

ALTER TABLE "menu_items"
  ADD CONSTRAINT "menu_items_price_check" CHECK (("price_per_person" IS NOT NULL) <> ("fixed_price" IS NOT NULL)),
  ADD CONSTRAINT "menu_items_discount_check" CHECK ("discount_pct" >= 0 AND "discount_pct" <= 100);

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_guests_check" CHECK ("guests" > 0),
  ADD CONSTRAINT "bookings_amounts_check" CHECK ("base_rent_fee" >= 0 AND "price_per_person" >= 0 AND "total_amount" >= 0 AND "deposit_amount" >= 0),
  ADD CONSTRAINT "bookings_discount_check" CHECK ("discount_pct" >= 0 AND "discount_pct" <= 100);

ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_overall_score_check" CHECK ("overall_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "reviews_food_score_check" CHECK ("food_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "reviews_service_score_check" CHECK ("service_score" BETWEEN 1 AND 5),
  ADD CONSTRAINT "reviews_cleanliness_score_check" CHECK ("cleanliness_score" BETWEEN 1 AND 5);

-- Exclude overlapping active bookings for the same hall. DAY and EVENING may
-- coexist; FULL_DAY overlaps both. The application must still reserve the
-- corresponding availability rows in the same transaction.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_active_overlap"
  EXCLUDE USING gist (
    "hall_id" WITH =,
    "event_date" WITH =,
    (int4range(
      CASE "slot" WHEN 'DAY'::"BookingSlot" THEN 1 WHEN 'EVENING'::"BookingSlot" THEN 2 ELSE 1 END,
      CASE "slot" WHEN 'DAY'::"BookingSlot" THEN 2 WHEN 'EVENING'::"BookingSlot" THEN 3 ELSE 3 END,
      '[)'
    )) WITH &&
  ) WHERE ("status" IN ('HELD'::"BookingStatus", 'CONFIRMED'::"BookingStatus"));

CREATE OR REPLACE FUNCTION "istag_validate_review_booking"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "bookings" b
    WHERE b."id" = NEW."booking_id"
      AND b."status" = 'COMPLETED'::"BookingStatus"
      AND b."user_id" = NEW."user_id"
      AND b."venue_id" = NEW."venue_id"
  ) THEN
    RAISE EXCEPTION 'Reviews require a completed booking owned by the reviewing user and venue';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "reviews_completed_booking_trigger"
BEFORE INSERT OR UPDATE ON "reviews"
FOR EACH ROW EXECUTE FUNCTION "istag_validate_review_booking"();

CREATE OR REPLACE FUNCTION "istag_refresh_venue_rating"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  affected_venue UUID;
BEGIN
  affected_venue := COALESCE(NEW."venue_id", OLD."venue_id");
  UPDATE "venues" v
  SET "rating_average" = COALESCE((SELECT ROUND(AVG(r."overall_score")::numeric, 2) FROM "reviews" r WHERE r."venue_id" = affected_venue), 0),
      "review_count" = (SELECT COUNT(*) FROM "reviews" r WHERE r."venue_id" = affected_venue),
      "updated_at" = CURRENT_TIMESTAMP
  WHERE v."id" = affected_venue;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "reviews_refresh_venue_rating_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "reviews"
FOR EACH ROW EXECUTE FUNCTION "istag_refresh_venue_rating"();
