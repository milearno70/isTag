-- Preserve an auditable history of explicit SMS consent grants and revocations.
CREATE TABLE "notification_consent_audits" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "action" VARCHAR(20) NOT NULL,
  "source" VARCHAR(40) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_consent_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_consent_audits_action_check"
    CHECK ("action" IN ('GRANTED', 'REVOKED')),
  CONSTRAINT "notification_consent_audits_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "notification_consent_audits_user_id_created_at_idx"
  ON "notification_consent_audits" ("user_id", "created_at");
