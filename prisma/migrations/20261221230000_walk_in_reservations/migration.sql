CREATE TYPE "TableReservationSource" AS ENUM ('CUSTOMER', 'WALK_IN');

ALTER TABLE "table_reservations"
  ALTER COLUMN "user_id" DROP NOT NULL,
  ADD COLUMN "customer_name" VARCHAR(160),
  ADD COLUMN "customer_phone" VARCHAR(32),
  ADD COLUMN "created_by_user_id" UUID,
  ADD COLUMN "source" "TableReservationSource" NOT NULL DEFAULT 'CUSTOMER';

ALTER TABLE "table_reservations"
  ADD CONSTRAINT "table_reservations_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "table_reservation_audits" (
  "id" UUID NOT NULL,
  "reservation_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "action" VARCHAR(40) NOT NULL,
  "from_status" "TableReservationStatus",
  "to_status" "TableReservationStatus",
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "table_reservation_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "table_reservation_audits_reservation_id_fkey"
    FOREIGN KEY ("reservation_id") REFERENCES "table_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "table_reservation_audits_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "table_reservation_audits_reservation_id_created_at_idx"
  ON "table_reservation_audits"("reservation_id", "created_at");
CREATE INDEX "table_reservation_audits_actor_user_id_created_at_idx"
  ON "table_reservation_audits"("actor_user_id", "created_at");
