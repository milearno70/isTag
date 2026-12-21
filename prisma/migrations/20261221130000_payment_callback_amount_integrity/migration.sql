-- Phase 2: enforce payment amount, currency, booking state and callback identity
-- at the PostgreSQL trust boundary. A valid provider signature alone is not
-- sufficient to prove that a callback belongs to this exact payable booking.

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
  IF p_booking_id IS NULL
     OR COALESCE(BTRIM(p_provider), '') = ''
     OR COALESCE(BTRIM(p_provider_tx_id), '') = ''
     OR COALESCE(BTRIM(p_idempotency_key), '') = ''
     OR p_gross_amount IS NULL
     OR p_gross_amount <= 0
     OR p_gross_amount <> ROUND(p_gross_amount, 2) THEN
    RAISE EXCEPTION 'Invalid payment callback fields' USING ERRCODE = '22023';
  END IF;

  -- A repeated provider event is accepted only when every payment identity
  -- attribute matches the original committed payment.
  SELECT p.id, p.booking_id, p.provider, p.provider_tx_id, p.idempotency_key,
         p.gross_amount, b.status, p.commission_amount, p.net_venue_amount
    INTO v_existing_pay
    FROM payments p
    JOIN bookings b ON b.id = p.booking_id
   WHERE p.idempotency_key = p_idempotency_key
      OR p.provider_tx_id = p_provider_tx_id
   ORDER BY CASE WHEN p.idempotency_key = p_idempotency_key THEN 0 ELSE 1 END
   LIMIT 1;

  IF FOUND THEN
    IF v_existing_pay.booking_id <> p_booking_id
       OR v_existing_pay.provider <> p_provider
       OR v_existing_pay.provider_tx_id IS DISTINCT FROM p_provider_tx_id
       OR v_existing_pay.idempotency_key <> p_idempotency_key
       OR v_existing_pay.gross_amount <> p_gross_amount THEN
      RAISE EXCEPTION 'Payment callback identity or amount mismatch' USING ERRCODE = 'P0001';
    END IF;

    RETURN QUERY SELECT
      v_existing_pay.id,
      v_existing_pay.status,
      v_existing_pay.commission_amount,
      v_existing_pay.net_venue_amount,
      TRUE;
    RETURN;
  END IF;

  -- Lock the booking before validating its payable state and expected amount.
  SELECT b.id, b.venue_id, b.hall_id, b.event_date, b.slot, b.status,
         b.booking_code, b.deposit_amount, b.currency, b.expires_at
    INTO v_booking
    FROM bookings b
   WHERE b.id = p_booking_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_booking.status <> 'HELD' THEN
    RAISE EXCEPTION 'Booking is not payable in its current state' USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.expires_at IS NULL OR v_booking.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Booking payment hold has expired' USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.currency <> 'AZN' OR p_gross_amount <> v_booking.deposit_amount THEN
    RAISE EXCEPTION 'Payment amount or currency does not match booking deposit' USING ERRCODE = 'P0001';
  END IF;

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
    gen_random_uuid(), v_booking.id, v_booking.venue_id, p_provider,
    p_provider_tx_id, p_idempotency_key, p_gross_amount, v_comm_amt, v_net_amt,
    'AZN', 'SUCCEEDED', p_raw_payload, NOW(), NOW(), NOW()
  )
  RETURNING id INTO v_pay_id;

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
     AND (v_booking.slot = 'FULL_DAY' OR slot = v_booking.slot);

  RETURN QUERY SELECT
    v_pay_id,
    'CONFIRMED'::"BookingStatus",
    v_comm_amt,
    v_net_amt,
    FALSE;
END;
$$;
