-- Administrative replay audit trail. Records are append-only from application routes.
CREATE TABLE "notification_delivery_audits" (
  "id" UUID NOT NULL,
  "delivery_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "action" VARCHAR(40) NOT NULL,
  "reason" VARCHAR(300) NOT NULL,
  "previous_status" "NotificationDeliveryStatus" NOT NULL,
  "previous_attempts" INTEGER NOT NULL,
  "previous_error" VARCHAR(1000),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_delivery_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_delivery_audits_delivery_id_fkey"
    FOREIGN KEY ("delivery_id") REFERENCES "notification_deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notification_delivery_audits_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notification_delivery_audits_previous_attempts_check"
    CHECK ("previous_attempts" >= 0)
);

CREATE INDEX "notification_delivery_audits_delivery_id_created_at_idx"
  ON "notification_delivery_audits" ("delivery_id", "created_at");
CREATE INDEX "notification_delivery_audits_actor_user_id_created_at_idx"
  ON "notification_delivery_audits" ("actor_user_id", "created_at");
