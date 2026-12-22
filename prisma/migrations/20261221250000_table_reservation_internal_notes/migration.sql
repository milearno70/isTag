CREATE TABLE "table_reservation_internal_notes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reservation_id" UUID NOT NULL,
  "author_user_id" UUID NOT NULL,
  "body" VARCHAR(2000) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "table_reservation_internal_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "table_reservation_internal_notes_reservation_id_created_at_idx"
  ON "table_reservation_internal_notes"("reservation_id", "created_at");
CREATE INDEX "table_reservation_internal_notes_author_user_id_created_at_idx"
  ON "table_reservation_internal_notes"("author_user_id", "created_at");

ALTER TABLE "table_reservation_internal_notes"
  ADD CONSTRAINT "table_reservation_internal_notes_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "table_reservations"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "table_reservation_internal_notes"
  ADD CONSTRAINT "table_reservation_internal_notes_author_user_id_fkey"
  FOREIGN KEY ("author_user_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
