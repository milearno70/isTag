-- Reviews must reference exactly one completed event booking or restaurant table visit.
ALTER TABLE "reviews" ALTER COLUMN "booking_id" DROP NOT NULL;
ALTER TABLE "reviews" ADD COLUMN "table_reservation_id" UUID;
ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_table_reservation_id_fkey"
  FOREIGN KEY ("table_reservation_id") REFERENCES "table_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "reviews_table_reservation_id_key" ON "reviews"("table_reservation_id");
ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_exactly_one_visit_check"
  CHECK (("booking_id" IS NOT NULL)::INTEGER + ("table_reservation_id" IS NOT NULL)::INTEGER = 1);


-- Keep the existing review trigger, but allow either kind of completed visit.
CREATE OR REPLACE FUNCTION "istag_validate_review_booking"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."booking_id" IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM "bookings" b
      WHERE b."id" = NEW."booking_id"
        AND b."status" = 'COMPLETED'::"BookingStatus"
        AND b."user_id" = NEW."user_id"
        AND b."venue_id" = NEW."venue_id"
    ) THEN
      RAISE EXCEPTION 'Reviews require a completed booking owned by the reviewing user and venue';
    END IF;
  ELSIF NEW."table_reservation_id" IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM "table_reservations" r
      WHERE r."id" = NEW."table_reservation_id"
        AND r."status" = 'COMPLETED'::"TableReservationStatus"
        AND r."user_id" = NEW."user_id"
        AND r."venue_id" = NEW."venue_id"
    ) THEN
      RAISE EXCEPTION 'Reviews require a completed restaurant visit owned by the reviewing user and venue';
    END IF;
  ELSE
    RAISE EXCEPTION 'A review must reference exactly one completed visit';
  END IF;
  RETURN NEW;
END;
$$;
