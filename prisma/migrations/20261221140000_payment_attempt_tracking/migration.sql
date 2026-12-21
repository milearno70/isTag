CREATE TABLE "payment_attempts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "booking_id" UUID NOT NULL,
  "provider" VARCHAR(60) NOT NULL,
  "provider_tx_id" VARCHAR(160),
  "gross_amount" DECIMAL(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'AZN',
  "status" VARCHAR(20) NOT NULL DEFAULT 'CREATED',
  "expires_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_attempts_booking_fkey" FOREIGN KEY ("booking_id")
    REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "payment_attempts_amount_check" CHECK ("gross_amount" > 0),
  CONSTRAINT "payment_attempts_currency_check" CHECK ("currency" = 'AZN'),
  CONSTRAINT "payment_attempts_status_check" CHECK ("status" IN ('CREATED', 'PENDING', 'VERIFIED', 'FAILED', 'EXPIRED'))
);

CREATE UNIQUE INDEX "payment_attempts_provider_tx_id_key" ON "payment_attempts"("provider_tx_id");
CREATE INDEX "payment_attempts_booking_provider_created_idx"
  ON "payment_attempts"("booking_id", "provider", "created_at");
