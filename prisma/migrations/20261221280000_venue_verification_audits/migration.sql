CREATE TABLE "venue_verification_audits" (
  "id" UUID NOT NULL,
  "venue_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "previous_status" "VenueStatus" NOT NULL,
  "new_status" "VenueStatus" NOT NULL,
  "reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "venue_verification_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "venue_verification_audits_venue_id_fkey"
    FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "venue_verification_audits_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "venue_verification_audits_venue_id_created_at_idx"
  ON "venue_verification_audits"("venue_id", "created_at");
CREATE INDEX "venue_verification_audits_actor_user_id_created_at_idx"
  ON "venue_verification_audits"("actor_user_id", "created_at");

CREATE OR REPLACE FUNCTION prevent_venue_verification_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'venue verification audit records are append-only';
END;
$$;

CREATE TRIGGER "venue_verification_audits_immutable"
BEFORE UPDATE OR DELETE ON "venue_verification_audits"
FOR EACH ROW EXECUTE FUNCTION prevent_venue_verification_audit_mutation();

CREATE TRIGGER "venue_verification_audits_no_truncate"
BEFORE TRUNCATE ON "venue_verification_audits"
FOR EACH STATEMENT EXECUTE FUNCTION prevent_venue_verification_audit_mutation();
