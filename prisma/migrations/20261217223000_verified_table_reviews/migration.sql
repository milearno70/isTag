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
