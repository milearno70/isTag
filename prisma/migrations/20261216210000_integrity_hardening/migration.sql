-- Incremental hardening. Earlier migrations are left untouched.
-- All functions run with timezone=UTC because TIMESTAMP(3) columns hold UTC (Prisma convention).

-- 1. New columns, foreign key and index (mirrored in schema.prisma)
ALTER TABLE "venues" ADD COLUMN "rejection_reason" VARCHAR(500);
ALTER TABLE "partner_applications" ADD COLUMN "category" "VenueCategory";

UPDATE "partner_applications" a SET "reviewed_by" = NULL
 WHERE a."reviewed_by" IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = a."reviewed_by");
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_reviewed_by_fkey"
  FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- 2. CHECK constraints. NOT VALID: enforced for every new or changed row without
--    failing the deployment on historical rows. Validate after reviewing old data.
ALTER TABLE "users" ADD CONSTRAINT "users_phone_format_check" CHECK ("phone" ~ '^\+994[0-9]{9}$') NOT VALID;
ALTER TABLE "halls" ADD CONSTRAINT "halls_rent_check" CHECK ("base_rent_fee" >= 0) NOT VALID;
ALTER TABLE "menu_items"
  ADD CONSTRAINT "menu_items_amounts_check" CHECK (COALESCE("price_per_person", 0) >= 0 AND COALESCE("fixed_price", 0) >= 0) NOT VALID,
  ADD CONSTRAINT "menu_items_currency_check" CHECK ("currency" = 'AZN') NOT VALID;
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_deposit_le_total_check" CHECK ("deposit_amount" <= "total_amount") NOT VALID,
  ADD CONSTRAINT "bookings_currency_check" CHECK ("currency" = 'AZN') NOT VALID;
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amounts_check" CHECK ("gross_amount" > 0 AND "commission_amount" >= 0 AND "net_venue_amount" >= 0
                                               AND "commission_amount" + "net_venue_amount" = "gross_amount") NOT VALID,
  ADD CONSTRAINT "payments_currency_check" CHECK ("currency" = 'AZN') NOT VALID;
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_check" CHECK ("amount" > 0) NOT VALID;

-- 3. Booking guard: hall/venue consistency, state machine, partner blocks
CREATE FUNCTION istag_guard_booking() RETURNS trigger LANGUAGE plpgsql SET timezone = 'UTC' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.hall_id <> OLD.hall_id OR NEW.venue_id <> OLD.venue_id THEN
    IF NOT EXISTS (SELECT 1 FROM halls h WHERE h.id = NEW.hall_id AND h.venue_id = NEW.venue_id) THEN
      RAISE EXCEPTION 'Zal bu məkana aid deyil' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status AND NOT (
       (OLD.status = 'HELD' AND NEW.status IN ('CONFIRMED', 'CANCELLED', 'EXPIRED'))
    OR (OLD.status = 'CONFIRMED' AND NEW.status IN ('COMPLETED', 'CANCELLED'))
  ) THEN
    RAISE EXCEPTION 'Bron statusu % -> % dəyişə bilməz', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('HELD', 'CONFIRMED') AND (
       TG_OP = 'INSERT' OR NEW.hall_id <> OLD.hall_id OR NEW.event_date <> OLD.event_date OR NEW.slot <> OLD.slot
  ) THEN
    PERFORM 1 FROM halls h WHERE h.id = NEW.hall_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM availability_calendar ac
                WHERE ac.hall_id = NEW.hall_id AND ac.date = NEW.event_date AND ac.status = 'BLOCKED'
                  AND (NEW.slot = 'FULL_DAY' OR ac.slot = 'FULL_DAY' OR ac.slot = NEW.slot)) THEN
      RAISE EXCEPTION 'Seçilmiş tarix təqvimdə bağlıdır' USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_guard_trigger BEFORE INSERT OR UPDATE ON "bookings"
  FOR EACH ROW EXECUTE FUNCTION istag_guard_booking();

-- 4. Calendar follows bookings (cancel / expire / confirm / delete)
CREATE FUNCTION istag_sync_calendar(p_hall UUID, p_date DATE) RETURNS void LANGUAGE plpgsql SET timezone = 'UTC' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM halls h WHERE h.id = p_hall) THEN RETURN; END IF;

  INSERT INTO availability_calendar (id, hall_id, date, slot, status, created_at, updated_at)
  SELECT gen_random_uuid(), p_hall, p_date, s.slot, 'FREE', NOW(), NOW()
    FROM unnest(enum_range(NULL::"BookingSlot")) AS s(slot)
   WHERE EXISTS (SELECT 1 FROM bookings b WHERE b.hall_id = p_hall AND b.event_date = p_date
                   AND b.status IN ('HELD', 'CONFIRMED', 'COMPLETED') AND (b.slot = 'FULL_DAY' OR b.slot = s.slot))
  ON CONFLICT (hall_id, date, slot) DO NOTHING;

  UPDATE availability_calendar ac
     SET status = x.status,
         note = CASE x.status WHEN 'BOOKED' THEN 'Booked by ' || x.code
                              WHEN 'HELD' THEN 'Held by ' || x.code
                              ELSE CASE WHEN ac.status = 'FREE' THEN ac.note END END,
         updated_at = NOW()
    FROM (SELECT c.id,
                 CASE WHEN b.status IS NULL THEN 'FREE'
                      WHEN b.status = 'HELD' THEN 'HELD'
                      ELSE 'BOOKED' END::"AvailabilityStatus" AS status,
                 b.booking_code AS code
            FROM availability_calendar c
            LEFT JOIN LATERAL (
              SELECT b.status, b.booking_code FROM bookings b
               WHERE b.hall_id = c.hall_id AND b.event_date = c.date
                 AND b.status IN ('HELD', 'CONFIRMED', 'COMPLETED')
                 AND (b.slot = 'FULL_DAY' OR b.slot = c.slot)
               ORDER BY (b.status = 'HELD') LIMIT 1) b ON TRUE
           WHERE c.hall_id = p_hall AND c.date = p_date AND c.status <> 'BLOCKED') x
   WHERE ac.id = x.id AND ac.status IS DISTINCT FROM x.status
     -- only release rows this system wrote; manual HELD/BOOKED entries stay
     AND (x.status <> 'FREE' OR ac.note LIKE 'Held by %' OR ac.note LIKE 'Booked by %');
END;
$$;

-- Repair rows left closed by bookings that were cancelled or expired before this migration.
SELECT istag_sync_calendar(t.hall_id, t.date)
  FROM (SELECT DISTINCT ac."hall_id", ac."date" FROM "availability_calendar" ac
         WHERE ac."status" IN ('HELD', 'BOOKED') AND (ac."note" LIKE 'Held by %' OR ac."note" LIKE 'Booked by %')) t;

CREATE FUNCTION istag_booking_calendar_trigger() RETURNS trigger LANGUAGE plpgsql SET timezone = 'UTC' AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM istag_sync_calendar(OLD.hall_id, OLD.event_date); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM istag_sync_calendar(NEW.hall_id, NEW.event_date); END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER bookings_calendar_trigger
  AFTER INSERT OR DELETE OR UPDATE OF status, hall_id, event_date, slot ON "bookings"
  FOR EACH ROW EXECUTE FUNCTION istag_booking_calendar_trigger();

-- 5. A partner cannot block a slot that already has an active booking
CREATE FUNCTION istag_guard_calendar_block() RETURNS trigger LANGUAGE plpgsql SET timezone = 'UTC' AS $$
BEGIN
  IF NEW.status = 'BLOCKED' THEN
    PERFORM 1 FROM halls h WHERE h.id = NEW.hall_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM bookings b
                WHERE b.hall_id = NEW.hall_id AND b.event_date = NEW.date
                  AND (b.status IN ('CONFIRMED', 'COMPLETED')
                       OR (b.status = 'HELD' AND (b.expires_at IS NULL OR b.expires_at > NOW())))
                  AND (NEW.slot = 'FULL_DAY' OR b.slot = 'FULL_DAY' OR b.slot = NEW.slot)) THEN
      RAISE EXCEPTION 'Bu tarixdə aktiv bron var, bloklamaq olmaz' USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER availability_block_guard_trigger BEFORE INSERT OR UPDATE ON "availability_calendar"
  FOR EACH ROW EXECUTE FUNCTION istag_guard_calendar_block();

-- 6. Payments and refunds
CREATE FUNCTION istag_guard_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bookings b WHERE b.id = NEW.booking_id AND b.venue_id = NEW.venue_id) THEN
    RAISE EXCEPTION 'Ödənişin məkanı bronun məkanı ilə uyğun deyil' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payments_guard_trigger BEFORE INSERT OR UPDATE OF booking_id, venue_id ON "payments"
  FOR EACH ROW EXECUTE FUNCTION istag_guard_payment();

CREATE FUNCTION istag_guard_refund() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_pay RECORD;
  v_sum NUMERIC(14,2);
BEGIN
  SELECT p.booking_id, p.gross_amount, p.status INTO v_pay FROM payments p WHERE p.id = NEW.payment_id FOR UPDATE;
  IF v_pay.booking_id IS DISTINCT FROM NEW.booking_id THEN
    RAISE EXCEPTION 'Refund başqa bronun ödənişinə bağlana bilməz' USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> 'REJECTED' THEN
    IF v_pay.status IN ('PENDING', 'FAILED') THEN
      RAISE EXCEPTION 'Uğurlu olmayan ödəniş geri qaytarıla bilməz' USING ERRCODE = '23514';
    END IF;
    SELECT COALESCE(SUM(r.amount), 0) INTO v_sum FROM refunds r
     WHERE r.payment_id = NEW.payment_id AND r.status <> 'REJECTED' AND r.id <> NEW.id;
    IF v_sum + NEW.amount > v_pay.gross_amount THEN
      RAISE EXCEPTION 'Refund məbləği ödənişdən çoxdur' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER refunds_guard_trigger BEFORE INSERT OR UPDATE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION istag_guard_refund();

CREATE FUNCTION istag_apply_refund_status() RETURNS trigger LANGUAGE plpgsql SET timezone = 'UTC' AS $$
BEGIN
  IF NEW.status = 'PROCESSED' THEN
    UPDATE payments p
       SET status = CASE WHEN (SELECT SUM(r.amount) FROM refunds r WHERE r.payment_id = p.id AND r.status = 'PROCESSED') >= p.gross_amount
                         THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END::"PaymentStatus",
           updated_at = NOW()
     WHERE p.id = NEW.payment_id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER refunds_payment_status_trigger AFTER INSERT OR UPDATE OF status ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION istag_apply_refund_status();

-- 7. Booking creation
ALTER FUNCTION istag_expire_held_bookings() SET timezone = 'UTC';

-- Idempotency lock + replay. Returns the existing booking id, or NULL for a new request.
CREATE FUNCTION istag_find_replay(p_user UUID, p_key TEXT, p_hall UUID, p_date DATE, p_slot "BookingSlot", p_guests INT)
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
  v RECORD;
BEGIN
  IF p_key IS NULL OR TRIM(p_key) = '' THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('booking:' || p_user::text || ':' || TRIM(p_key), 0));
  SELECT b.id, b.hall_id, b.event_date, b.slot, b.guests INTO v
    FROM bookings b WHERE b.user_id = p_user AND b.idempotency_key = TRIM(p_key);
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF (v.hall_id, v.event_date, v.slot, v.guests) IS DISTINCT FROM (p_hall, p_date, p_slot, p_guests) THEN
    RAISE EXCEPTION 'Idempotency-Key başqa sorğu üçün istifadə olunub (IST01)' USING ERRCODE = 'IST01';
  END IF;
  RETURN v.id;
END;
$$;

-- Validates the request, locks the hall and releases stale holds for that hall/date only.
CREATE FUNCTION istag_lock_slot(p_hall UUID, p_date DATE, p_slot "BookingSlot", p_guests INT,
                                OUT o_venue_id UUID, OUT o_rent NUMERIC, OUT o_discount NUMERIC)
LANGUAGE plpgsql SET timezone = 'UTC' AS $$
DECLARE
  v_hall RECORD;
BEGIN
  IF p_guests IS NULL OR p_guests < 1 THEN
    RAISE EXCEPTION 'Qonaq sayı ən azı 1 olmalıdır' USING ERRCODE = '22023';
  END IF;
  IF p_date IS NULL OR p_date < (NOW() AT TIME ZONE 'Asia/Baku')::DATE THEN
    RAISE EXCEPTION 'Keçmiş tarix üçün bron yaratmaq olmaz' USING ERRCODE = '22023';
  END IF;

  SELECT h.venue_id, h.min_capacity, h.max_capacity, h.base_rent_fee, v.status AS venue_status
    INTO v_hall FROM halls h JOIN venues v ON v.id = h.venue_id
   WHERE h.id = p_hall FOR UPDATE OF h;
  IF NOT FOUND THEN RAISE EXCEPTION 'Zal tapılmadı' USING ERRCODE = 'P0002'; END IF;
  IF v_hall.venue_status <> 'APPROVED' THEN RAISE EXCEPTION 'Məkan aktiv deyil' USING ERRCODE = 'P0001'; END IF;
  IF p_guests < v_hall.min_capacity OR p_guests > v_hall.max_capacity THEN
    RAISE EXCEPTION 'Qonaq sayı (% nəfər) zalın tutumuna (% - %) uyğun deyil',
      p_guests, v_hall.min_capacity, v_hall.max_capacity USING ERRCODE = '22023';
  END IF;

  UPDATE bookings b SET status = 'EXPIRED', updated_at = NOW()
   WHERE b.hall_id = p_hall AND b.event_date = p_date AND b.status = 'HELD' AND b.expires_at <= NOW();

  IF EXISTS (SELECT 1 FROM bookings b
              WHERE b.hall_id = p_hall AND b.event_date = p_date AND b.status IN ('HELD', 'CONFIRMED', 'COMPLETED')
                AND (p_slot = 'FULL_DAY' OR b.slot = 'FULL_DAY' OR b.slot = p_slot)) THEN
    RAISE EXCEPTION 'Seçilmiş tarix və vaxt slotu artıq bron edilib' USING ERRCODE = '23P01';
  END IF;

  -- manual entries without a booking row
  IF EXISTS (SELECT 1 FROM availability_calendar ac
              WHERE ac.hall_id = p_hall AND ac.date = p_date AND ac.status IN ('HELD', 'BOOKED', 'BLOCKED')
                AND (p_slot = 'FULL_DAY' OR ac.slot = 'FULL_DAY' OR ac.slot = p_slot)) THEN
    RAISE EXCEPTION 'Seçilmiş tarix təqvimdə bağlıdır' USING ERRCODE = '23P01';
  END IF;

  o_venue_id := v_hall.venue_id;
  o_rent := v_hall.base_rent_fee;
  SELECT COALESCE(MAX(ac.discount_pct), 0) INTO o_discount FROM availability_calendar ac
   WHERE ac.hall_id = p_hall AND ac.date = p_date AND ac.slot IN (p_slot, 'FULL_DAY');
END;
$$;

-- Same signature and result columns as before; pricing rules unchanged.
CREATE OR REPLACE FUNCTION istag_create_booking(
  p_user_id UUID, p_hall_id UUID, p_event_date DATE, p_slot "BookingSlot", p_guests INT,
  p_menu_item_ids UUID[] DEFAULT '{}', p_idempotency_key VARCHAR(128) DEFAULT NULL,
  p_deposit_pct NUMERIC(5,2) DEFAULT 30.00
)
RETURNS TABLE (booking_id UUID, booking_code VARCHAR(32), status "BookingStatus", total_amount NUMERIC(12,2),
               deposit_amount NUMERIC(12,2), expires_at TIMESTAMP(3), is_idempotent_replay BOOLEAN)
LANGUAGE plpgsql SET timezone = 'UTC' AS $$
#variable_conflict use_column
DECLARE
  v_id UUID;
  v_slot RECORD;
  v_found INT;
  v_menu NUMERIC(12,2);
  v_total NUMERIC(12,2);
BEGIN
  v_id := istag_find_replay(p_user_id, p_idempotency_key, p_hall_id, p_event_date, p_slot, p_guests);
  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT b.id, b.booking_code, b.status, b.total_amount, b.deposit_amount, b.expires_at, TRUE
                   FROM bookings b WHERE b.id = v_id;
    RETURN;
  END IF;
  IF p_deposit_pct IS NOT NULL AND (p_deposit_pct < 0 OR p_deposit_pct > 100) THEN
    RAISE EXCEPTION 'Beh faizi 0-100 aralığında olmalıdır' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_slot FROM istag_lock_slot(p_hall_id, p_event_date, p_slot, p_guests);

  SELECT COUNT(*),
         COALESCE(SUM(ROUND(COALESCE(mi.fixed_price, mi.price_per_person * p_guests) * (1 - mi.discount_pct / 100.0), 2)), 0)
    INTO v_found, v_menu
    FROM menu_items mi
   WHERE mi.id = ANY(COALESCE(p_menu_item_ids, '{}')) AND mi.venue_id = v_slot.o_venue_id AND mi.active;
  -- unknown, inactive or foreign-venue items used to be skipped silently (undercharging)
  IF v_found <> (SELECT COUNT(DISTINCT x) FROM unnest(COALESCE(p_menu_item_ids, '{}')) AS x) THEN
    RAISE EXCEPTION 'Menyu elementi tapılmadı' USING ERRCODE = 'P0002';
  END IF;

  v_total := ROUND((v_slot.o_rent + v_menu) * (1 - v_slot.o_discount / 100.0), 2);

  RETURN QUERY
  INSERT INTO bookings AS b (id, booking_code, user_id, venue_id, hall_id, event_date, slot, guests, base_rent_fee,
    price_per_person, total_amount, deposit_amount, discount_pct, status, idempotency_key, expires_at, created_at, updated_at)
  VALUES (gen_random_uuid(), istag_generate_booking_code(), p_user_id, v_slot.o_venue_id, p_hall_id, p_event_date, p_slot,
    p_guests, v_slot.o_rent, ROUND(v_menu / p_guests, 2), v_total,
    ROUND(v_total * COALESCE(p_deposit_pct, 30.00) / 100.0, 2), v_slot.o_discount, 'HELD',
    NULLIF(TRIM(p_idempotency_key), ''), NOW() + INTERVAL '15 minutes', NOW(), NOW())
  RETURNING b.id, b.booking_code, b.status, b.total_amount, b.deposit_amount, b.expires_at, FALSE;
END;
$$;

-- For the HTTP API: the per-person price is computed by the server quote engine
-- (packages, swaps, extras), so the stored total equals what the customer saw.
-- Never pass a price received from the browser.
CREATE FUNCTION istag_create_quoted_booking(
  p_user_id UUID, p_hall_id UUID, p_event_date DATE, p_slot "BookingSlot", p_guests INT,
  p_price_per_person NUMERIC(12,2), p_idempotency_key VARCHAR(128), p_deposit_pct NUMERIC(5,2) DEFAULT 20.00
)
RETURNS TABLE (booking_id UUID, is_idempotent_replay BOOLEAN)
LANGUAGE plpgsql SET timezone = 'UTC' AS $$
#variable_conflict use_column
DECLARE
  v_id UUID;
  v_slot RECORD;
  v_total NUMERIC(12,2);
BEGIN
  v_id := istag_find_replay(p_user_id, p_idempotency_key, p_hall_id, p_event_date, p_slot, p_guests);
  IF v_id IS NOT NULL THEN RETURN QUERY SELECT v_id, TRUE; RETURN; END IF;
  IF p_price_per_person IS NULL OR p_price_per_person < 0 OR p_deposit_pct IS NULL OR p_deposit_pct < 0 OR p_deposit_pct > 100 THEN
    RAISE EXCEPTION 'Qiymət və ya beh faizi yanlışdır' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_slot FROM istag_lock_slot(p_hall_id, p_event_date, p_slot, p_guests);
  v_total := p_price_per_person * p_guests;

  RETURN QUERY
  INSERT INTO bookings AS b (id, booking_code, user_id, venue_id, hall_id, event_date, slot, guests, price_per_person,
    total_amount, deposit_amount, status, idempotency_key, expires_at, created_at, updated_at)
  VALUES (gen_random_uuid(), istag_generate_booking_code(), p_user_id, v_slot.o_venue_id, p_hall_id, p_event_date, p_slot,
    p_guests, p_price_per_person, v_total, ROUND(v_total * p_deposit_pct / 100.0, 2), 'HELD',
    NULLIF(TRIM(p_idempotency_key), ''), NOW() + INTERVAL '15 minutes', NOW(), NOW())
  RETURNING b.id, FALSE;
END;
$$;

CREATE FUNCTION istag_cancel_booking(p_booking_id UUID, p_user_id UUID)
RETURNS "BookingStatus" LANGUAGE plpgsql SET timezone = 'UTC' AS $$
DECLARE
  v RECORD;
BEGIN
  SELECT b.status, b.hall_id INTO v FROM bookings b WHERE b.id = p_booking_id AND b.user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bron tapılmadı' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM halls h WHERE h.id = v.hall_id FOR UPDATE;
  UPDATE bookings SET status = 'CANCELLED', expires_at = NULL, updated_at = NOW()
   WHERE id = p_booking_id AND status IN ('HELD', 'CONFIRMED');
  IF NOT FOUND THEN RAISE EXCEPTION 'Bu rezervasiya artıq ləğv edilə bilməz' USING ERRCODE = 'P0001'; END IF;
  RETURN 'CANCELLED';
END;
$$;

-- 8. Payment confirmation. Same signature/result columns.
--    Behaviour change: money that arrives late or twice is now RECORDED with a
--    REQUESTED refund (returned booking_status <> CONFIRMED) instead of being raised/accepted.
CREATE OR REPLACE FUNCTION istag_confirm_payment(
  p_booking_id UUID, p_provider VARCHAR(60), p_provider_tx_id VARCHAR(160), p_idempotency_key VARCHAR(128),
  p_gross_amount NUMERIC(12,2), p_raw_payload JSONB DEFAULT NULL
)
RETURNS TABLE (payment_id UUID, booking_status "BookingStatus", commission_amount NUMERIC(12,2),
               net_venue_amount NUMERIC(12,2), already_processed BOOLEAN)
LANGUAGE plpgsql SET timezone = 'UTC' AS $$
#variable_conflict use_column
DECLARE
  v_b RECORD;
  v_old RECORD;
  v_status "BookingStatus";
  v_comm NUMERIC(12,2);
  v_pay UUID;
  v_refund_reason TEXT;
BEGIN
  IF p_idempotency_key IS NULL OR TRIM(p_idempotency_key) = '' OR p_gross_amount IS NULL OR p_gross_amount <= 0 THEN
    RAISE EXCEPTION 'Idempotency açarı və müsbət məbləğ tələb olunur' USING ERRCODE = '22023';
  END IF;

  -- hall first, then booking: same lock order as booking creation and cancellation
  SELECT b.hall_id INTO v_b FROM bookings b WHERE b.id = p_booking_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bron tapılmadı' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM halls h WHERE h.id = v_b.hall_id FOR UPDATE;
  SELECT b.* INTO v_b FROM bookings b WHERE b.id = p_booking_id FOR UPDATE;

  SELECT p.id, p.booking_id, p.commission_amount, p.net_venue_amount INTO v_old
    FROM payments p
   WHERE p.idempotency_key = p_idempotency_key OR (p_provider_tx_id IS NOT NULL AND p.provider_tx_id = p_provider_tx_id)
   LIMIT 1;
  IF FOUND THEN
    IF v_old.booking_id <> p_booking_id THEN
      RAISE EXCEPTION 'Bu ödəniş açarı başqa brona aiddir' USING ERRCODE = 'IST01';
    END IF;
    RETURN QUERY SELECT v_old.id, v_b.status, v_old.commission_amount, v_old.net_venue_amount, TRUE;
    RETURN;
  END IF;

  v_status := v_b.status;
  IF v_status = 'HELD' AND v_b.expires_at <= NOW() THEN
    UPDATE bookings SET status = 'EXPIRED', updated_at = NOW() WHERE id = p_booking_id;
    v_status := 'EXPIRED';
  END IF;

  IF v_status = 'HELD' THEN
    IF p_gross_amount <> v_b.deposit_amount AND p_gross_amount <> v_b.total_amount THEN
      RAISE EXCEPTION 'Ödəniş məbləği (%) beh (%) və ya yekun (%) ilə uyğun deyil',
        p_gross_amount, v_b.deposit_amount, v_b.total_amount USING ERRCODE = '22023';
    END IF;
  ELSIF v_status IN ('EXPIRED', 'CANCELLED') THEN
    v_refund_reason := 'Late payment for ' || v_status || ' booking';
  ELSIF p_gross_amount IS DISTINCT FROM v_b.total_amount
        - (SELECT COALESCE(SUM(p.gross_amount), 0) FROM payments p WHERE p.booking_id = v_b.id AND p.status = 'SUCCEEDED') THEN
    -- anything other than the exact outstanding balance is a duplicate charge
    v_refund_reason := 'Duplicate payment for ' || v_status || ' booking';
  END IF;

  SELECT ROUND(p_gross_amount * v.commission_rate / 100.0, 2) INTO v_comm FROM venues v WHERE v.id = v_b.venue_id;

  INSERT INTO payments (id, booking_id, venue_id, provider, provider_tx_id, idempotency_key, gross_amount,
    commission_amount, net_venue_amount, status, raw_payload, paid_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_b.id, v_b.venue_id, COALESCE(p_provider, 'kapital_bank'), p_provider_tx_id,
    p_idempotency_key, p_gross_amount, v_comm, p_gross_amount - v_comm, 'SUCCEEDED', p_raw_payload, NOW(), NOW(), NOW())
  RETURNING id INTO v_pay;

  IF v_refund_reason IS NOT NULL THEN
    INSERT INTO refunds (id, payment_id, booking_id, amount, reason, status, created_at, updated_at)
    VALUES (gen_random_uuid(), v_pay, v_b.id, p_gross_amount, v_refund_reason, 'REQUESTED', NOW(), NOW());
  ELSIF v_status = 'HELD' THEN
    UPDATE bookings SET status = 'CONFIRMED', expires_at = NULL, updated_at = NOW() WHERE id = v_b.id;
    v_status := 'CONFIRMED';
  END IF;

  RETURN QUERY SELECT v_pay, v_status, v_comm, p_gross_amount - v_comm, FALSE;
END;
$$;
