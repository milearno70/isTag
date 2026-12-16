CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'PROCESSED');

-- CreateEnum
CREATE TYPE "PartnerApplicationStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "availability_calendar" ADD COLUMN     "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "value_score" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "venues" ADD COLUMN     "commission_rate" DECIMAL(5,2) NOT NULL DEFAULT 10.00;

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "provider" VARCHAR(60) NOT NULL DEFAULT 'kapital_bank',
    "provider_tx_id" VARCHAR(160),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "gross_amount" DECIMAL(12,2) NOT NULL,
    "commission_amount" DECIMAL(12,2) NOT NULL,
    "net_venue_amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'AZN',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "raw_payload" JSONB,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "provider_refund_id" VARCHAR(160),
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_applications" (
    "id" UUID NOT NULL,
    "applicant_name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(32) NOT NULL,
    "email" VARCHAR(255),
    "venue_name" VARCHAR(200) NOT NULL,
    "district" VARCHAR(120) NOT NULL,
    "address" VARCHAR(300) NOT NULL,
    "capacity_estimate" INTEGER,
    "notes" TEXT,
    "status" "PartnerApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_tx_id_key" ON "payments"("provider_tx_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "payments_booking_id_idx" ON "payments"("booking_id");

-- CreateIndex
CREATE INDEX "payments_venue_id_status_idx" ON "payments"("venue_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_refund_id_key" ON "refunds"("provider_refund_id");

-- CreateIndex
CREATE INDEX "refunds_booking_id_idx" ON "refunds"("booking_id");

-- CreateIndex
CREATE INDEX "partner_applications_status_created_at_idx" ON "partner_applications"("status", "created_at");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- 1. CHECK məhdudiyyətləri və əlavə indekslər
-- ============================================================================
ALTER TABLE "venues"
  DROP CONSTRAINT IF EXISTS "chk_venues_commission_rate",
  ADD CONSTRAINT "chk_venues_commission_rate" CHECK ("commission_rate" >= 0 AND "commission_rate" <= 100);

ALTER TABLE "availability_calendar"
  DROP CONSTRAINT IF EXISTS "chk_calendar_discount_pct",
  ADD CONSTRAINT "chk_calendar_discount_pct" CHECK ("discount_pct" >= 0 AND "discount_pct" <= 100);

ALTER TABLE "reviews"
  DROP CONSTRAINT IF EXISTS "chk_reviews_value_score",
  ADD CONSTRAINT "chk_reviews_value_score" CHECK ("value_score" BETWEEN 1 AND 5);

CREATE INDEX IF NOT EXISTS "idx_bookings_held_expires_at"
  ON "bookings" ("expires_at")
  WHERE "status" = 'HELD';

-- ============================================================================
-- 2. Köməkçi funksiya: Unikal IST-YYYY-XXXX bron kodu generasiyası
-- ============================================================================
CREATE OR REPLACE FUNCTION istag_generate_booking_code()
RETURNS VARCHAR(32)
LANGUAGE plpgsql
AS $$
DECLARE
  v_year TEXT := TO_CHAR(NOW() AT TIME ZONE 'Asia/Baku', 'YYYY');
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_suffix TEXT;
  v_code VARCHAR(32);
  v_exists BOOLEAN;
BEGIN
  LOOP
    v_suffix := '';
    FOR i IN 1..4 LOOP
      v_suffix := v_suffix || SUBSTR(v_chars, FLOOR(RANDOM() * LENGTH(v_chars) + 1)::INT, 1);
    END LOOP;
    v_code := 'IST-' || v_year || '-' || v_suffix;
    SELECT EXISTS(SELECT 1 FROM bookings WHERE booking_code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_code;
END;
$$;

-- ============================================================================
-- 3. 15 dəqiqəlik müddəti bitmiş HELD bronları EXPIRED edən funksiya
-- ============================================================================
CREATE OR REPLACE FUNCTION istag_expire_held_bookings()
RETURNS INT
LANGUAGE plpgsql
AS $$
DECLARE
  v_expired_count INT := 0;
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    UPDATE bookings
       SET status = 'EXPIRED',
           updated_at = NOW()
     WHERE status = 'HELD'
       AND expires_at IS NOT NULL
       AND expires_at <= NOW()
    RETURNING id, hall_id, event_date, slot
  LOOP
    v_expired_count := v_expired_count + 1;

    UPDATE availability_calendar ac
       SET status = 'FREE',
           note = NULL,
           updated_at = NOW()
     WHERE ac.hall_id = v_rec.hall_id
       AND ac.date = v_rec.event_date
       AND ac.status = 'HELD'
       AND (
         v_rec.slot = 'FULL_DAY'
         OR ac.slot = v_rec.slot
       )
       AND NOT EXISTS (
         SELECT 1
           FROM bookings b2
          WHERE b2.hall_id = v_rec.hall_id
            AND b2.event_date = v_rec.event_date
            AND b2.id <> v_rec.id
            AND b2.status IN ('HELD', 'CONFIRMED')
            AND (
              b2.slot = 'FULL_DAY'
              OR ac.slot = 'FULL_DAY'
              OR b2.slot = ac.slot
            )
       );
  END LOOP;

  RETURN v_expired_count;
END;
$$;

-- ============================================================================
-- 4. Atomik bron yaratma funksiyası: istag_create_booking
--    - Idempotency qoruması
--    - Hall üzrə FOR UPDATE səviyyəsində concurrency kilidi
--    - FULL_DAY <-> DAY / EVENING çarpaz slot yoxlaması
--    - base_rent_fee + menu_set (price_per_person * guests və ya fixed_price)
--      + extra menyular + discount_pct hesablanması
--    - 15 dəqiqəlik HELD statusu və availability_calendar sinxronizasiyası
-- ============================================================================
CREATE OR REPLACE FUNCTION istag_create_booking(
  p_user_id UUID,
  p_hall_id UUID,
  p_event_date DATE,
  p_slot "BookingSlot",
  p_guests INT,
  p_menu_item_ids UUID[] DEFAULT '{}',
  p_idempotency_key VARCHAR(128) DEFAULT NULL,
  p_deposit_pct NUMERIC(5,2) DEFAULT 30.00
)
RETURNS TABLE (
  booking_id UUID,
  booking_code VARCHAR(32),
  status "BookingStatus",
  total_amount NUMERIC(12,2),
  deposit_amount NUMERIC(12,2),
  expires_at TIMESTAMP(3),
  is_idempotent_replay BOOLEAN
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing RECORD;
  v_hall RECORD;
  v_conflict_count INT;
  v_cal_discount NUMERIC(5,2) := 0;
  v_menu_subtotal NUMERIC(12,2) := 0;
  v_gross_subtotal NUMERIC(12,2) := 0;
  v_total NUMERIC(12,2) := 0;
  v_deposit NUMERIC(12,2) := 0;
  v_weighted_ppp NUMERIC(12,2) := 0;
  v_booking_id UUID;
  v_booking_code VARCHAR(32);
  v_expires_at TIMESTAMP(3);
  v_item RECORD;
  v_item_line NUMERIC(12,2);
  v_slot_to_sync "BookingSlot";
BEGIN
  IF p_guests IS NULL OR p_guests < 1 THEN
    RAISE EXCEPTION 'Qonaq sayı ən azı 1 olmalıdır' USING ERRCODE = '22023';
  END IF;

  IF p_event_date < (NOW() AT TIME ZONE 'Asia/Baku')::DATE THEN
    RAISE EXCEPTION 'Keçmiş tarix üçün bron yaratmaq olmaz' USING ERRCODE = '22023';
  END IF;

  -- 1. Idempotency yoxlaması
  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT b.id, b.booking_code, b.status, b.total_amount, b.deposit_amount, b.expires_at
      INTO v_existing
      FROM bookings b
     WHERE b.user_id = p_user_id
       AND b.idempotency_key = p_idempotency_key
     LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT
        v_existing.id,
        v_existing.booking_code,
        v_existing.status,
        v_existing.total_amount,
        v_existing.deposit_amount,
        v_existing.expires_at,
        TRUE;
      RETURN;
    END IF;
  END IF;

  -- 2. Zal sətrini FOR UPDATE ilə kilidlə (race-condition qarşısını almaq üçün)
  SELECT h.id, h.venue_id, h.min_capacity, h.max_capacity, h.base_rent_fee, v.status AS venue_status
    INTO v_hall
    FROM halls h
    JOIN venues v ON v.id = h.venue_id
   WHERE h.id = p_hall_id
     FOR UPDATE OF h;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Zal tapılmadı' USING ERRCODE = 'P0002';
  END IF;

  IF v_hall.venue_status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Məkan aktiv deyil' USING ERRCODE = 'P0001';
  END IF;

  IF p_guests < v_hall.min_capacity OR p_guests > v_hall.max_capacity THEN
    RAISE EXCEPTION 'Qonaq sayı (% nəfər) zalın tutumuna (% - %) uyğun deyil',
      p_guests, v_hall.min_capacity, v_hall.max_capacity USING ERRCODE = '22023';
  END IF;

  -- 3. Vaxtı bitmiş HELD bronları əvvəlcə təmizlə ki, azad olmuş slot bloklanmasın
  PERFORM istag_expire_held_bookings();

  -- 4. Aktiv bronlar üzrə FULL_DAY <-> DAY/EVENING çarpaz yoxlaması
  SELECT COUNT(*)
    INTO v_conflict_count
    FROM bookings b
   WHERE b.hall_id = p_hall_id
     AND b.event_date = p_event_date
     AND b.status IN ('HELD', 'CONFIRMED')
     AND (
       p_slot = 'FULL_DAY'
       OR b.slot = 'FULL_DAY'
       OR b.slot = p_slot
     );

  IF v_conflict_count > 0 THEN
    RAISE EXCEPTION 'Seçilmiş tarix və vaxt slotu artıq bron edilib' USING ERRCODE = '23P01';
  END IF;

  -- 5. Təqvimdə BLOCKED / BOOKED / HELD statusu yoxlaması və endirim faizinin oxunması
  SELECT COUNT(*)
    INTO v_conflict_count
    FROM availability_calendar ac
   WHERE ac.hall_id = p_hall_id
     AND ac.date = p_event_date
     AND ac.status IN ('HELD', 'BOOKED', 'BLOCKED')
     AND (
       p_slot = 'FULL_DAY'
       OR ac.slot = 'FULL_DAY'
       OR ac.slot = p_slot
     );

  IF v_conflict_count > 0 THEN
    RAISE EXCEPTION 'Seçilmiş tarix təqvimdə bağlıdır' USING ERRCODE = '23P01';
  END IF;

  SELECT COALESCE(MAX(ac.discount_pct), 0)
    INTO v_cal_discount
    FROM availability_calendar ac
   WHERE ac.hall_id = p_hall_id
     AND ac.date = p_event_date
     AND ac.slot IN (p_slot, 'FULL_DAY');

  -- 6. Menyu paketləri və əlavələrin (Sabit qiymətli Ad Günü Seti daxil) hesablanması
  IF p_menu_item_ids IS NOT NULL AND COALESCE(ARRAY_LENGTH(p_menu_item_ids, 1), 0) > 0 THEN
    FOR v_item IN
      SELECT mi.id, mi.kind, mi.price_per_person, mi.fixed_price, mi.discount_pct
        FROM menu_items mi
       WHERE mi.id = ANY(p_menu_item_ids)
         AND mi.venue_id = v_hall.venue_id
         AND mi.active = TRUE
    LOOP
      IF v_item.fixed_price IS NOT NULL THEN
        v_item_line := v_item.fixed_price * (1 - COALESCE(v_item.discount_pct, 0) / 100.0);
      ELSIF v_item.price_per_person IS NOT NULL THEN
        v_item_line := (v_item.price_per_person * p_guests) * (1 - COALESCE(v_item.discount_pct, 0) / 100.0);
      ELSE
        v_item_line := 0;
      END IF;
      v_menu_subtotal := v_menu_subtotal + ROUND(v_item_line, 2);
    END LOOP;
  END IF;

  v_gross_subtotal := COALESCE(v_hall.base_rent_fee, 0) + v_menu_subtotal;
  v_total := ROUND(v_gross_subtotal * (1 - COALESCE(v_cal_discount, 0) / 100.0), 2);
  v_deposit := ROUND(v_total * (COALESCE(p_deposit_pct, 30.00) / 100.0), 2);
  v_weighted_ppp := ROUND(v_menu_subtotal / p_guests, 2);

  v_booking_code := istag_generate_booking_code();
  v_expires_at := (NOW() + INTERVAL '15 minutes')::TIMESTAMP(3);

  INSERT INTO bookings (
    id, booking_code, user_id, venue_id, hall_id, event_date, slot, guests,
    base_rent_fee, price_per_person, total_amount, deposit_amount, discount_pct,
    currency, status, idempotency_key, expires_at, created_at, updated_at
  )
  VALUES (
    gen_random_uuid(), v_booking_code, p_user_id, v_hall.venue_id, p_hall_id, p_event_date, p_slot, p_guests,
    COALESCE(v_hall.base_rent_fee, 0), v_weighted_ppp, v_total, v_deposit, v_cal_discount,
    'AZN', 'HELD', NULLIF(TRIM(p_idempotency_key), ''), v_expires_at, NOW(), NOW()
  )
  RETURNING id INTO v_booking_id;

  -- 7. Təqvim cədvəlini HELD olaraq sinxronlaşdır
  IF p_slot = 'FULL_DAY' THEN
    FOREACH v_slot_to_sync IN ARRAY ARRAY['FULL_DAY'::"BookingSlot", 'DAY'::"BookingSlot", 'EVENING'::"BookingSlot"]
    LOOP
      INSERT INTO availability_calendar (id, hall_id, date, slot, status, discount_pct, note, created_at, updated_at)
      VALUES (gen_random_uuid(), p_hall_id, p_event_date, v_slot_to_sync, 'HELD', v_cal_discount, 'Held by ' || v_booking_code, NOW(), NOW())
      ON CONFLICT (hall_id, date, slot)
      DO UPDATE SET status = 'HELD', note = 'Held by ' || v_booking_code, updated_at = NOW();
    END LOOP;
  ELSE
    INSERT INTO availability_calendar (id, hall_id, date, slot, status, discount_pct, note, created_at, updated_at)
    VALUES (gen_random_uuid(), p_hall_id, p_event_date, p_slot, 'HELD', v_cal_discount, 'Held by ' || v_booking_code, NOW(), NOW())
    ON CONFLICT (hall_id, date, slot)
    DO UPDATE SET status = 'HELD', note = 'Held by ' || v_booking_code, updated_at = NOW();
  END IF;

  RETURN QUERY SELECT
    v_booking_id,
    v_booking_code,
    'HELD'::"BookingStatus",
    v_total,
    v_deposit,
    v_expires_at,
    FALSE;
END;
$$;

-- ============================================================================
-- 5. Idempotent ödəniş təsdiqi və komissiya bölgüsü: istag_confirm_payment
-- ============================================================================
CREATE OR REPLACE FUNCTION istag_confirm_payment(
  p_booking_id UUID,
  p_provider VARCHAR(60),
  p_provider_tx_id VARCHAR(160),
  p_idempotency_key VARCHAR(128),
  p_gross_amount NUMERIC(12,2),
  p_raw_payload JSONB DEFAULT NULL
)
RETURNS TABLE (
  payment_id UUID,
  booking_status "BookingStatus",
  commission_amount NUMERIC(12,2),
  net_venue_amount NUMERIC(12,2),
  already_processed BOOLEAN
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing_pay RECORD;
  v_booking RECORD;
  v_comm_rate NUMERIC(5,2);
  v_comm_amt NUMERIC(12,2);
  v_net_amt NUMERIC(12,2);
  v_pay_id UUID;
BEGIN
  -- 1. Eyni idempotency_key və ya provider_tx_id ilə təkrar webhook yoxlaması
  SELECT p.id, b.status, p.commission_amount, p.net_venue_amount
    INTO v_existing_pay
    FROM payments p
    JOIN bookings b ON b.id = p.booking_id
   WHERE p.idempotency_key = p_idempotency_key
      OR (p_provider_tx_id IS NOT NULL AND p.provider_tx_id = p_provider_tx_id)
   LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_existing_pay.id,
      v_existing_pay.status,
      v_existing_pay.commission_amount,
      v_existing_pay.net_venue_amount,
      TRUE;
    RETURN;
  END IF;

  -- 2. Bronu FOR UPDATE ilə kilidlə
  SELECT b.id, b.venue_id, b.hall_id, b.event_date, b.slot, b.status, b.booking_code
    INTO v_booking
    FROM bookings b
   WHERE b.id = p_booking_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bron tapılmadı' USING ERRCODE = 'P0002';
  END IF;

  IF v_booking.status IN ('CANCELLED', 'EXPIRED') THEN
    RAISE EXCEPTION 'Ləğv edilmiş və ya vaxtı bitmiş bron üçün ödəniş təsdiqlənə bilməz' USING ERRCODE = 'P0001';
  END IF;

  -- 3. Məkanın komissiya faizinə görə bölgü
  SELECT COALESCE(v.commission_rate, 10.00)
    INTO v_comm_rate
    FROM venues v
   WHERE v.id = v_booking.venue_id;

  v_comm_amt := ROUND(p_gross_amount * (v_comm_rate / 100.0), 2);
  v_net_amt := p_gross_amount - v_comm_amt;

  INSERT INTO payments (
    id, booking_id, venue_id, provider, provider_tx_id, idempotency_key,
    gross_amount, commission_amount, net_venue_amount, currency, status,
    raw_payload, paid_at, created_at, updated_at
  )
  VALUES (
    gen_random_uuid(), v_booking.id, v_booking.venue_id, COALESCE(p_provider, 'kapital_bank'),
    p_provider_tx_id, p_idempotency_key, p_gross_amount, v_comm_amt, v_net_amt,
    'AZN', 'SUCCEEDED', p_raw_payload, NOW(), NOW(), NOW()
  )
  RETURNING id INTO v_pay_id;

  -- 4. Bronu CONFIRMED et və təqvimdəki slotu BOOKED et
  UPDATE bookings
     SET status = 'CONFIRMED',
         expires_at = NULL,
         updated_at = NOW()
   WHERE id = v_booking.id;

  UPDATE availability_calendar
     SET status = 'BOOKED',
         note = 'Booked by ' || v_booking.booking_code,
         updated_at = NOW()
   WHERE hall_id = v_booking.hall_id
     AND date = v_booking.event_date
     AND (
       v_booking.slot = 'FULL_DAY'
       OR slot = v_booking.slot
     );

  RETURN QUERY SELECT
    v_pay_id,
    'CONFIRMED'::"BookingStatus",
    v_comm_amt,
    v_net_amt,
    FALSE;
END;
$$;

-- ============================================================================
-- 6. VENUE_STAFF rolu üçün maliyyə/komissiya məlumatlarını gizlədən RBAC View-lar
-- ============================================================================
CREATE OR REPLACE VIEW v_partner_venues_staff AS
SELECT
  id,
  owner_id,
  name,
  slug,
  category,
  status,
  district,
  address,
  latitude,
  longitude,
  cover_url,
  description,
  rating_average,
  review_count,
  created_at,
  updated_at
FROM venues;

CREATE OR REPLACE VIEW v_partner_bookings_staff AS
SELECT
  id,
  booking_code,
  user_id,
  venue_id,
  hall_id,
  event_date,
  slot,
  guests,
  currency,
  status,
  expires_at,
  created_at,
  updated_at
FROM bookings;
