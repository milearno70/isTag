\set ON_ERROR_STOP on
-- Self-contained: creates its own fixtures and rolls them back.
BEGIN;

DO $$
DECLARE
  v_customer_id UUID;
  v_hall_id UUID;
  v_venue_id UUID;
  v_std_menu_id UUID;
  v_bday_set_id UUID;
  v_test_date DATE := (NOW() AT TIME ZONE 'Asia/Baku')::DATE + 45;

  v_b1 RECORD;
  v_b1_replay RECORD;
  v_pay1 RECORD;
  v_pay1_replay RECORD;
  v_b2 RECORD;
  v_expired_count INT;
  v_cal_status TEXT;
  v_conflict_blocked BOOLEAN := FALSE;
  v_staff_has_commission BOOLEAN;
BEGIN
  RAISE NOTICE '=== [TEST 1] Test istifadeci, zal ve menyu ID-lerinin oxunmasi ===';
  v_customer_id := gen_random_uuid(); v_venue_id := gen_random_uuid(); v_hall_id := gen_random_uuid();
  v_std_menu_id := gen_random_uuid(); v_bday_set_id := gen_random_uuid();
  INSERT INTO users(id,phone,name,updated_at) VALUES (v_customer_id,'+994000000009','verify',now());
  INSERT INTO venues(id,name,slug,category,district,address,description,updated_at)
    VALUES (v_venue_id,'verify',v_venue_id::text,'WEDDING_HALL','d','a','x',now());
  INSERT INTO halls(id,venue_id,name,min_capacity,max_capacity,base_rent_fee,photos,updated_at)
    VALUES (v_hall_id,v_venue_id,'verify',1,600,1500,'[]',now());
  INSERT INTO menu_items(id,venue_id,name,kind,price_per_person,fixed_price,items,updated_at)
    VALUES (v_std_menu_id,v_venue_id,'std','MENU_SET',95,NULL,'[]',now()),
           (v_bday_set_id,v_venue_id,'bday','MENU_SET',NULL,450,'[]',now());

  -- Evvelki yarimciq test qaligi varsa temizle
  DELETE FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE hall_id = v_hall_id AND event_date IN (v_test_date, v_test_date + 1));
  DELETE FROM bookings WHERE hall_id = v_hall_id AND event_date IN (v_test_date, v_test_date + 1);
  DELETE FROM availability_calendar WHERE hall_id = v_hall_id AND date IN (v_test_date, v_test_date + 1);

  -- Teqvimde hemin test tarixine 10% endirim yazaq
  INSERT INTO availability_calendar (id, hall_id, date, slot, status, discount_pct, note, created_at, updated_at)
  VALUES (gen_random_uuid(), v_hall_id, v_test_date, 'EVENING', 'FREE', 10.00, 'Verify test 10% discount', NOW(), NOW())
  ON CONFLICT (hall_id, date, slot)
  DO UPDATE SET status = 'FREE', discount_pct = 10.00, updated_at = NOW();

  RAISE NOTICE '=== [TEST 2] Atomik bron yaratma (Base rent + Per-person + Sabit Ad Gunu Seti + 10%% endirim) ===';
  -- Hesab: 1500 (rent) + (95 * 200 = 19000) + 450 (Ad Gunu Seti) = 20950 -> 10% endirimle = 18855.00 AZN, 30% depozit = 5656.50 AZN
  SELECT * INTO v_b1
    FROM istag_create_booking(
      v_customer_id,
      v_hall_id,
      v_test_date,
      'EVENING',
      200,
      ARRAY[v_std_menu_id, v_bday_set_id],
      'verify-idem-booking-001',
      30.00
    );

  IF v_b1.total_amount <> 18855.00 OR v_b1.deposit_amount <> 5656.50 OR v_b1.is_idempotent_replay IS TRUE THEN
    RAISE EXCEPTION 'TEST 2 UGURSUZ: Gozlenilen 18855.00 / 5656.50, alinan % / %', v_b1.total_amount, v_b1.deposit_amount;
  END IF;
  RAISE NOTICE 'TEST 2 OK -> Code: %, Total: % AZN, Deposit: % AZN', v_b1.booking_code, v_b1.total_amount, v_b1.deposit_amount;

  RAISE NOTICE '=== [TEST 3] Idempotency yoxlamasi (eyni acar ile tekrar sorgu) ===';
  SELECT * INTO v_b1_replay
    FROM istag_create_booking(
      v_customer_id,
      v_hall_id,
      v_test_date,
      'EVENING',
      200,
      ARRAY[v_std_menu_id, v_bday_set_id],
      'verify-idem-booking-001',
      30.00
    );

  IF v_b1_replay.booking_id <> v_b1.booking_id OR v_b1_replay.is_idempotent_replay IS NOT TRUE THEN
    RAISE EXCEPTION 'TEST 3 UGURSUZ: Idempotent replay duzgun islemedi';
  END IF;
  RAISE NOTICE 'TEST 3 OK -> Eyni booking_id (%) qaytarildi, replay=TRUE', v_b1_replay.booking_id;

  RAISE NOTICE '=== [TEST 4] FULL_DAY carpaz slot toqqusmasi (EVENING tutulubsa FULL_DAY bloklanmalidir) ===';
  BEGIN
    PERFORM * FROM istag_create_booking(
      v_customer_id,
      v_hall_id,
      v_test_date,
      'FULL_DAY',
      200,
      ARRAY[v_std_menu_id],
      'verify-idem-conflict-002',
      30.00
    );
  EXCEPTION WHEN SQLSTATE '23P01' THEN
    v_conflict_blocked := TRUE;
  END;

  IF NOT v_conflict_blocked THEN
    RAISE EXCEPTION 'TEST 4 UGURSUZ: FULL_DAY carpaz slot toqqusmasi bloklanmadi!';
  END IF;
  RAISE NOTICE 'TEST 4 OK -> FULL_DAY toqqusmasi SQLSTATE 23P01 ile bloklandi';

  RAISE NOTICE '=== [TEST 5] Idempotent odenis tesdiqi ve komissiya bolgusu ===';
  SELECT * INTO v_pay1
    FROM istag_confirm_payment(
      v_b1.booking_id,
      'kapital_bank',
      'KB-VERIFY-TX-001',
      'verify-pay-idem-001',
      v_b1.deposit_amount,
      '{"gateway":"kapital_bank","ok":true}'::JSONB
    );

  IF v_pay1.booking_status <> 'CONFIRMED' OR v_pay1.commission_amount <> 565.65 OR v_pay1.net_venue_amount <> 5090.85 THEN
    RAISE EXCEPTION 'TEST 5 UGURSUZ: Komissiya bolgusu sehvdir: % / %', v_pay1.commission_amount, v_pay1.net_venue_amount;
  END IF;

  SELECT * INTO v_pay1_replay
    FROM istag_confirm_payment(
      v_b1.booking_id,
      'kapital_bank',
      'KB-VERIFY-TX-001',
      'verify-pay-idem-001',
      v_b1.deposit_amount,
      NULL
    );

  IF v_pay1_replay.payment_id <> v_pay1.payment_id OR v_pay1_replay.already_processed IS NOT TRUE THEN
    RAISE EXCEPTION 'TEST 5B UGURSUZ: Tekrar odenis webhook-u dublikat yaratdi!';
  END IF;
  RAISE NOTICE 'TEST 5 OK -> Status: CONFIRMED, Komissiya: % AZN, Net: % AZN, Tekrar webhook qorundu', v_pay1.commission_amount, v_pay1.net_venue_amount;

  RAISE NOTICE '=== [TEST 6] 15 deqiqelik HELD bronun vaxti bitdikde EXPIRED olmasi ve slotun acilmasi ===';
  SELECT * INTO v_b2
    FROM istag_create_booking(
      v_customer_id,
      v_hall_id,
      v_test_date + 1,
      'DAY',
      180,
      ARRAY[v_std_menu_id],
      'verify-idem-expire-003',
      30.00
    );

  UPDATE bookings SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = v_b2.booking_id;

  v_expired_count := istag_expire_held_bookings();
  SELECT status::TEXT INTO v_cal_status
    FROM availability_calendar
   WHERE hall_id = v_hall_id AND date = v_test_date + 1 AND slot = 'DAY';

  IF v_expired_count < 1 OR v_cal_status <> 'FREE' THEN
    RAISE EXCEPTION 'TEST 6 UGURSUZ: Vaxti bitmis bron EXPIRED olmadi ve ya teqvim FREE olmadi (status=%)', v_cal_status;
  END IF;
  RAISE NOTICE 'TEST 6 OK -> Expired count: %, Teqvim yeniden FREE oldu', v_expired_count;

  RAISE NOTICE '=== [TEST 7] VENUE_STAFF RBAC View gizliliyi (commission_rate / total_amount gizlidir) ===';
  SELECT EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_name IN ('v_partner_venues_staff', 'v_partner_bookings_staff')
       AND column_name IN ('commission_rate', 'total_amount', 'deposit_amount', 'base_rent_fee', 'price_per_person')
  ) INTO v_staff_has_commission;

  IF v_staff_has_commission THEN
    RAISE EXCEPTION 'TEST 7 UGURSUZ: VENUE_STAFF view-larinda maliyye sutunlari gorunur!';
  END IF;
  RAISE NOTICE 'TEST 7 OK -> VENUE_STAFF view-larinda maliyye ve komissiya sutunlari tam gizlidir';

  -- Test datalarini temizle
  DELETE FROM payments WHERE booking_id IN (v_b1.booking_id, v_b2.booking_id);
  DELETE FROM bookings WHERE id IN (v_b1.booking_id, v_b2.booking_id);
  DELETE FROM availability_calendar WHERE hall_id = v_hall_id AND date IN (v_test_date, v_test_date + 1);

  RAISE NOTICE '=== BUTUN 7 VERIFICATION TESTI UGURLA KECDI! ===';
END $$;
ROLLBACK;
