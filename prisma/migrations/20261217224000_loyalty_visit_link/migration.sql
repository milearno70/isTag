ALTER TABLE "loyalty_transactions"
  ADD COLUMN "table_reservation_id" UUID;
ALTER TABLE "loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_table_reservation_id_fkey"
  FOREIGN KEY ("table_reservation_id") REFERENCES "table_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "loyalty_transactions_table_reservation_id_key"
  ON "loyalty_transactions"("table_reservation_id");
