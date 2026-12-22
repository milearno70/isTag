-- Transactional SMS outbox. In-app notifications remain available regardless of SMS consent.
CREATE TYPE "NotificationChannel" AS ENUM ('SMS');
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'PROCESSING', 'DELIVERED', 'DEAD', 'CANCELLED');

CREATE TABLE "notification_preferences" (
  "user_id" UUID NOT NULL,
  "sms_enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "sms_consent_at" TIMESTAMPTZ(3),
  "sms_consent_source" VARCHAR(40),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "notification_preferences_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "notification_deliveries" (
  "id" UUID NOT NULL,
  "notification_id" UUID NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "recipient" VARCHAR(255) NOT NULL,
  "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_at" TIMESTAMPTZ(3),
  "delivered_at" TIMESTAMPTZ(3),
  "provider_message_id" VARCHAR(180),
  "last_error" VARCHAR(1000),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_deliveries_notification_id_fkey"
    FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "notification_deliveries_notification_id_channel_key" UNIQUE ("notification_id", "channel"),
  CONSTRAINT "notification_deliveries_attempts_check" CHECK ("attempts" >= 0)
);

CREATE INDEX "notification_deliveries_status_available_at_created_at_idx"
  ON "notification_deliveries" ("status", "available_at", "created_at");

-- Create an SMS delivery job in the same transaction as the in-app notification,
-- but only for verified phone numbers with explicit opt-in.
CREATE OR REPLACE FUNCTION "istag_enqueue_notification_sms"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."type" IN ('BOOKING_UPDATE', 'PAYMENT_UPDATE', 'WAITLIST_OFFER') THEN
    INSERT INTO "notification_deliveries" (
      "id", "notification_id", "channel", "recipient", "status",
      "attempts", "available_at", "created_at", "updated_at"
    )
    SELECT
      gen_random_uuid(), NEW."id", 'SMS'::"NotificationChannel", u."phone",
      'PENDING'::"NotificationDeliveryStatus", 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM "users" u
    JOIN "notification_preferences" p ON p."user_id" = u."id"
    WHERE u."id" = NEW."user_id"
      AND u."is_verified" = TRUE
      AND p."sms_enabled" = TRUE
      AND p."sms_consent_at" IS NOT NULL
    ON CONFLICT ("notification_id", "channel") DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "notifications_enqueue_sms_after_insert"
AFTER INSERT ON "notifications"
FOR EACH ROW
EXECUTE FUNCTION "istag_enqueue_notification_sms"();
