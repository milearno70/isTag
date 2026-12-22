-- psql -v ON_ERROR_STOP=1 -f prisma/tests/integrity.sql  (migrated DB; rolls everything back)
BEGIN;
SET LOCAL timezone = 'Asia/Baku';
CREATE TEMP TABLE results(name text, ok boolean) ON COMMIT DROP;

CREATE FUNCTION pg_temp.check_(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN INSERT INTO results VALUES (p_name, COALESCE(p_ok, false)); END $$;
CREATE FUNCTION pg_temp.rejects(p_name text, p_state text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE p_sql; INSERT INTO results VALUES (p_name, false);
  EXCEPTION WHEN OTHERS THEN INSERT INTO results VALUES (p_name || ' [' || SQLSTATE || ']', SQLSTATE = p_state);
  END;
END $$;

DO $$
DECLARE
  u uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  v uuid := gen_random_uuid(); v2 uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); m uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  rt uuid := gen_random_uuid(); tr uuid := gen_random_uuid(); tr2 uuid := gen_random_uuid();
  d date := (now() AT TIME ZONE 'Asia/Baku')::date + 200;
  b record; b2 record; p record; p2 record; q record; rid uuid;
BEGIN
  INSERT INTO users(id,phone,name,updated_at) VALUES (u,'+994000000001','t1',now()),(u2,'+994000000002','t2',now());
  INSERT INTO venues(id,name,slug,category,district,address,description,updated_at)
    VALUES (v,'T1',v::text,'LOUNGE','d','a','x',now()),(v2,'T2',v2::text,'LOUNGE','d','a','x',now());
  INSERT INTO halls(id,venue_id,name,max_capacity,base_rent_fee,photos,updated_at) VALUES (h,v,'H',500,1000,'[]',now());
  INSERT INTO menu_items(id,venue_id,name,kind,price_per_person,items,updated_at)
    VALUES (m,v,'M','MENU_SET',50,'[]',now()),(m2,v2,'M','MENU_SET',50,'[]',now());

  SELECT * INTO b FROM istag_create_booking(u,h,d,'DAY',100,ARRAY[m],'t-1',30);
  PERFORM pg_temp.check_('price = rent + menu', b.total_amount = 6000 AND b.deposit_amount = 1800);
  PERFORM pg_temp.check_('hold is 15 min in a non-UTC session',
    abs(extract(epoch FROM b.expires_at - (now() AT TIME ZONE 'UTC')) - 900) < 2);
  SELECT * INTO b2 FROM istag_create_booking(u,h,d,'DAY',100,ARRAY[m],'t-1',30);
  PERFORM pg_temp.check_('idempotent replay', b2.booking_id = b.booking_id AND b2.is_idempotent_replay);
  PERFORM pg_temp.rejects('same key, different request','IST01', format('SELECT * FROM istag_create_booking(%L,%L,%L,%L,100,ARRAY[%L]::uuid[],%L)',u,h,d+1,'DAY',m,'t-1'));
  PERFORM pg_temp.rejects('foreign-venue menu item','P0002', format('SELECT * FROM istag_create_booking(%L,%L,%L,%L,100,ARRAY[%L]::uuid[])',u,h,d+1,'DAY',m2));
  PERFORM pg_temp.rejects('FULL_DAY over DAY','23P01', format('SELECT * FROM istag_create_booking(%L,%L,%L,%L,10)',u2,h,d,'FULL_DAY'));
  PERFORM pg_temp.rejects('direct INSERT overlap hits exclusion constraint','23P01',
    format('INSERT INTO bookings(id,booking_code,user_id,venue_id,hall_id,event_date,slot,guests,total_amount,deposit_amount,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,%L,%L,1,0,0,now())','IST-T-X',u2,v,h,d,'DAY'));
  PERFORM pg_temp.rejects('partner block over active booking','23P01', format('INSERT INTO availability_calendar(id,hall_id,date,slot,status,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,now())',h,d,'FULL_DAY','BLOCKED'));
  INSERT INTO availability_calendar(id,hall_id,date,slot,status,updated_at) VALUES (gen_random_uuid(),h,d+2,'FULL_DAY','BLOCKED',now());
  PERFORM pg_temp.rejects('booking on blocked date','23P01', format('SELECT * FROM istag_create_booking(%L,%L,%L,%L,10)',u,h,d+2,'EVENING'));
  PERFORM pg_temp.rejects('direct INSERT on blocked date','23P01',
    format('INSERT INTO bookings(id,booking_code,user_id,venue_id,hall_id,event_date,slot,guests,total_amount,deposit_amount,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,%L,%L,1,0,0,now())','IST-T-Y',u,v,h,d+2,'DAY'));
  PERFORM pg_temp.rejects('booking venue must own hall','23514', format('UPDATE bookings SET venue_id=%L WHERE id=%L',v2,b.booking_id));
  SELECT * INTO p2 FROM istag_confirm_payment(b.booking_id,'x','tx-under','p-under',0.01);
  PERFORM pg_temp.check_('underpayment recorded but booking not confirmed', p2.booking_status='HELD'
    AND EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p2.payment_id AND r.status='REQUESTED' AND r.amount=0.01));
  SELECT * INTO p2 FROM istag_confirm_payment(b.booking_id,'x','tx-over','p-over',1800.01);
  PERFORM pg_temp.check_('overpayment recorded for refund but booking not confirmed', p2.booking_status='HELD'
    AND EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p2.payment_id AND r.status='REQUESTED' AND r.amount=1800.01));
  PERFORM pg_temp.rejects('booking currency constrained to AZN','23514',
    format('UPDATE bookings SET currency=%L WHERE id=%L','USD',b.booking_id));

  SELECT * INTO p FROM istag_confirm_payment(b.booking_id,'x','tx1','p1',1800);
  PERFORM pg_temp.check_('payment confirms + 10% split', p.booking_status='CONFIRMED' AND p.commission_amount=180 AND p.net_venue_amount=1620);
  SELECT * INTO p2 FROM istag_confirm_payment(b.booking_id,'x','tx1','p1',1800);
  PERFORM pg_temp.check_('webhook replay', p2.already_processed AND p2.payment_id=p.payment_id);
  PERFORM pg_temp.rejects('same webhook key with changed amount rejected','IST01',
    format('SELECT * FROM istag_confirm_payment(%L,%L,%L,%L,1800.01)',b.booking_id,'x','tx1','p1'));
  PERFORM pg_temp.rejects('same provider transaction with changed key rejected','IST01',
    format('SELECT * FROM istag_confirm_payment(%L,%L,%L,%L,1800)',b.booking_id,'x','tx1','different-key'));
  PERFORM pg_temp.check_('calendar BOOKED', (SELECT status='BOOKED' FROM availability_calendar WHERE hall_id=h AND date=d AND slot='DAY'));
  SELECT * INTO p2 FROM istag_confirm_payment(b.booking_id,'x','tx-balance','p-balance',4200);
  PERFORM pg_temp.check_('balance uses net paid amount after pending refunds', p2.booking_status='CONFIRMED'
    AND NOT EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p2.payment_id));
  PERFORM pg_temp.rejects('refunds cannot exceed payment','23514', format('INSERT INTO refunds(id,payment_id,booking_id,amount,reason,updated_at) VALUES (gen_random_uuid(),%L,%L,1800.01,%L,now())',p.payment_id,b.booking_id,'r'));
  rid := gen_random_uuid();
  INSERT INTO refunds(id,payment_id,booking_id,amount,reason,updated_at) VALUES (rid,p.payment_id,b.booking_id,800,'r',now());
  UPDATE refunds SET status='PROCESSED' WHERE id=rid;
  PERFORM pg_temp.check_('partial refund status', (SELECT status='PARTIALLY_REFUNDED' FROM payments WHERE id=p.payment_id));
  INSERT INTO refunds(id,payment_id,booking_id,amount,reason,status,updated_at) VALUES (gen_random_uuid(),p.payment_id,b.booking_id,1000,'r','PROCESSED',now());
  PERFORM pg_temp.check_('full refund status', (SELECT status='REFUNDED' FROM payments WHERE id=p.payment_id));
  UPDATE refunds SET status='REJECTED' WHERE payment_id=p.payment_id AND amount=1000;
  PERFORM pg_temp.check_('rejected refund restores remaining payment status', (SELECT status='PARTIALLY_REFUNDED' FROM payments WHERE id=p.payment_id));
  SELECT * INTO p2 FROM istag_confirm_payment(b.booking_id,'x','tx2','p2',100);
  PERFORM pg_temp.check_('duplicate charge uses a distinct payment record', p2.payment_id <> p.payment_id);
  PERFORM pg_temp.check_('duplicate charge recorded with refund request',
    EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p2.payment_id AND r.status='REQUESTED' AND r.amount=100));

  PERFORM pg_temp.rejects('cannot cancel another user booking','P0002', format('SELECT istag_cancel_booking(%L,%L)',b.booking_id,u2));
  PERFORM istag_cancel_booking(b.booking_id,u);
  SELECT * INTO p2 FROM istag_confirm_payment(b.booking_id,'x','tx-cancelled','p-cancelled',1800);
  PERFORM pg_temp.check_('payment after cancellation is recorded for refund', p2.booking_status='CANCELLED'
    AND EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p2.payment_id AND r.status='REQUESTED'));
  PERFORM pg_temp.check_('cancel frees calendar', (SELECT bool_and(status='FREE') FROM availability_calendar WHERE hall_id=h AND date=d));
  PERFORM pg_temp.rejects('cancelled cannot be revived','23514', format('UPDATE bookings SET status=%L WHERE id=%L','CONFIRMED',b.booking_id));
  SELECT * INTO b2 FROM istag_create_booking(u2,h,d,'FULL_DAY',10,ARRAY[m],'t-2');
  PERFORM pg_temp.check_('slot reusable after cancel', b2.status='HELD');

  UPDATE bookings SET expires_at = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE id=b2.booking_id;
  SELECT * INTO p FROM istag_confirm_payment(b2.booking_id,'x','tx3','p3',b2.deposit_amount);
  PERFORM pg_temp.check_('late payment: expired + recorded + refund requested', p.booking_status='EXPIRED'
    AND EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p.payment_id AND r.status='REQUESTED'));
  PERFORM pg_temp.check_('expiry frees calendar', (SELECT bool_and(status='FREE') FROM availability_calendar WHERE hall_id=h AND date=d));
  PERFORM pg_temp.rejects('key reused for another booking','IST01', format('SELECT * FROM istag_confirm_payment(%L,%L,%L,%L,10)',b2.booking_id,'x','tx1','p1'));

  SELECT * INTO q FROM istag_create_quoted_booking(u,h,d+3,'FULL_DAY',120,85.00,'t-q');
  PERFORM pg_temp.check_('quoted booking total/deposit', (SELECT total_amount=10200 AND deposit_amount=2040 FROM bookings WHERE id=q.booking_id));

  SELECT * INTO p FROM istag_confirm_payment(q.booking_id,'x','tx4','p4',2040);
  SELECT * INTO p2 FROM istag_confirm_payment(q.booking_id,'x','tx5','p5',8160);
  PERFORM pg_temp.check_('balance payment accepted without refund', p2.booking_status='CONFIRMED'
    AND NOT EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p2.payment_id));
  INSERT INTO availability_calendar(id,hall_id,date,slot,status,note,updated_at) VALUES (gen_random_uuid(),h,d+4,'DAY','BOOKED','phone order',now());
  PERFORM pg_temp.rejects('manually booked date','23P01', format('SELECT * FROM istag_create_booking(%L,%L,%L,%L,10)',u,h,d+4,'DAY'));
  PERFORM istag_sync_calendar(h,d+4);
  PERFORM pg_temp.check_('sync keeps manual entries', (SELECT status='BOOKED' FROM availability_calendar WHERE hall_id=h AND date=d+4 AND slot='DAY'));

  PERFORM pg_temp.rejects('bad phone','23514', format('INSERT INTO users(id,phone,name,updated_at) VALUES (gen_random_uuid(),%L,%L,now())','12345','x'));
  PERFORM pg_temp.rejects('negative menu price','23514', format('UPDATE menu_items SET price_per_person=-1 WHERE id=%L',m));
  PERFORM pg_temp.rejects('unknown reviewer','23503', format('INSERT INTO partner_applications(id,applicant_name,phone,venue_name,district,address,reviewed_by,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,%L,gen_random_uuid(),now())','a','b','c','d','e'));
  PERFORM pg_temp.rejects('review before completion','P0001', format('INSERT INTO reviews(id,booking_id,user_id,venue_id,overall_score,food_score,service_score,cleanliness_score,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,5,5,5,5,now())',q.booking_id,u,v));

  INSERT INTO restaurant_tables(id,venue_id,name,capacity,min_capacity,updated_at)
    VALUES (rt,v,'Restaurant Table',4,1,now());
  INSERT INTO table_reservation_policies(venue_id,turnover_buffer_minutes,updated_at)
    VALUES (v,15,now());
  INSERT INTO table_reservations(id,booking_code,user_id,venue_id,table_id,reservation_date,starts_at,ends_at,party_size,status,idempotency_key,updated_at)
    VALUES (tr,'IST-TABLE-1',u,v,rt,d+10,(d+10)::timestamp + time '18:00',(d+10)::timestamp + time '20:00',2,'CONFIRMED','table-test-1',now());
  PERFORM pg_temp.check_('restaurant table reservation persisted', EXISTS(SELECT 1 FROM table_reservations WHERE id=tr AND status='CONFIRMED'));
  PERFORM pg_temp.rejects('overlapping table reservation blocked','23P01',
    format('INSERT INTO table_reservations(id,booking_code,user_id,venue_id,table_id,reservation_date,starts_at,ends_at,party_size,status,idempotency_key,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,%L,%L,%L,2,%L,%L,now())',
      'IST-TABLE-OVERLAP',u2,v,rt,d+10,(d+10)::timestamp + time '19:00',(d+10)::timestamp + time '21:00','CONFIRMED','table-test-overlap'));
  PERFORM pg_temp.rejects('turnover buffer blocks next table reservation','23P01',
    format('INSERT INTO table_reservations(id,booking_code,user_id,venue_id,table_id,reservation_date,starts_at,ends_at,party_size,status,idempotency_key,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,%L,%L,%L,2,%L,%L,now())',
      'IST-TABLE-BUFFER',u2,v,rt,d+10,(d+10)::timestamp + time '20:05',(d+10)::timestamp + time '21:05','CONFIRMED','table-test-buffer'));
  PERFORM pg_temp.check_('turnover buffer is persisted on reservation',
    (SELECT blocked_until = ends_at + interval '15 minutes' FROM table_reservations WHERE id=tr));
  PERFORM pg_temp.rejects('table capacity enforced','23514',
    format('INSERT INTO table_reservations(id,booking_code,user_id,venue_id,table_id,reservation_date,starts_at,ends_at,party_size,status,idempotency_key,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,%L,%L,%L,%L,5,%L,%L,now())',
      'IST-TABLE-CAPACITY',u2,v,rt,d+11,(d+11)::timestamp + time '18:00',(d+11)::timestamp + time '20:00','CONFIRMED','table-test-capacity'));
  INSERT INTO table_reservations(id,booking_code,user_id,venue_id,table_id,reservation_date,starts_at,ends_at,party_size,status,idempotency_key,updated_at)
    VALUES (tr2,'IST-TABLE-2',u,v,rt,d+11,(d+11)::timestamp + time '18:00',(d+11)::timestamp + time '20:00',2,'CONFIRMED','table-test-2',now());
  PERFORM pg_temp.rejects('table review before completed visit','P0001',
    format('INSERT INTO reviews(id,table_reservation_id,user_id,venue_id,overall_score,food_score,service_score,cleanliness_score,updated_at) VALUES (gen_random_uuid(),%L,%L,%L,5,5,5,5,now())',tr2,u,v));
  UPDATE table_reservations SET status='COMPLETED' WHERE id=tr;
  INSERT INTO reviews(id,table_reservation_id,user_id,venue_id,overall_score,food_score,service_score,cleanliness_score,updated_at)
    VALUES (gen_random_uuid(),tr,u,v,5,5,5,5,now());
  PERFORM pg_temp.check_('verified review accepts completed table visit', EXISTS(SELECT 1 FROM reviews WHERE table_reservation_id=tr));
  INSERT INTO favorites(user_id,venue_id) VALUES (u,v);
  PERFORM pg_temp.rejects('favorite unique per user and venue','23505', format('INSERT INTO favorites(user_id,venue_id) VALUES (%L,%L)',u,v));

  PERFORM pg_temp.rejects('user with bookings cannot be deleted','23503', format('DELETE FROM users WHERE id=%L',u));
  PERFORM pg_temp.rejects('venue with bookings cannot be deleted','23503', format('DELETE FROM venues WHERE id=%L',v));
END $$;

SELECT CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || name FROM results;
SELECT count(*) FILTER (WHERE ok) || ' passed, ' || count(*) FILTER (WHERE NOT ok) || ' failed' FROM results;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM results WHERE NOT ok) THEN RAISE EXCEPTION 'integrity tests failed'; END IF; END $$;
ROLLBACK;
