CREATE TYPE "VenueMediaStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "VenueMediaAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'REMOVED');

ALTER TABLE "venues"
  ADD COLUMN "cover_image_status" "VenueMediaStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "cover_image_rejection_reason" VARCHAR(500),
  ADD COLUMN "cover_image_reviewed_at" TIMESTAMPTZ(3),
  ADD COLUMN "cover_image_reviewer_id" UUID;

ALTER TABLE "venues"
  ADD CONSTRAINT "venues_cover_image_reviewer_id_fkey"
  FOREIGN KEY ("cover_image_reviewer_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "venue_media_audits" (
  "id" UUID NOT NULL,
  "venue_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "action" "VenueMediaAction" NOT NULL,
  "image_url" VARCHAR(500) NOT NULL,
  "previous_status" "VenueMediaStatus" NOT NULL,
  "new_status" "VenueMediaStatus" NOT NULL,
  "reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "venue_media_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "venue_media_audits_venue_id_fkey"
    FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "venue_media_audits_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "venue_media_audits_venue_id_created_at_idx"
  ON "venue_media_audits"("venue_id", "created_at");
CREATE INDEX "venue_media_audits_actor_user_id_created_at_idx"
  ON "venue_media_audits"("actor_user_id", "created_at");

CREATE OR REPLACE FUNCTION prevent_venue_media_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'venue media audit records are append-only';
END;
$$;

CREATE TRIGGER "venue_media_audits_immutable"
BEFORE UPDATE OR DELETE ON "venue_media_audits"
FOR EACH ROW EXECUTE FUNCTION prevent_venue_media_audit_mutation();

CREATE TRIGGER "venue_media_audits_no_truncate"
BEFORE TRUNCATE ON "venue_media_audits"
FOR EACH STATEMENT EXECUTE FUNCTION prevent_venue_media_audit_mutation();
