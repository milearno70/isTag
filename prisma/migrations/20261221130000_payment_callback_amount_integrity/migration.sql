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
LANGUAGE plpgsql SET timezone = 'UTC' AS $istag_payment$
DECLARE
  v_existing_pay RECORD;
  v_booking RECORD;
  v_comm_rate NUMERIC(5,2);
  v_comm_amt NUMERIC(12,2);
  v_net_amt NUMERIC(12,2);
  v_pay_id UUID;
  v_refund_reason TEXT;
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

  -- Lock booking before checking its state and expected amount.
  SELECT b.id, b.venue_id, b.hall_id, b.event_date, b.slot, b.status,
         b.booking_code, b.deposit_amount, b.currency, b.expires_at
    INTO v_booking
    FROM bookings b
   WHERE b.id = p_booking_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  -- Check replay only after acquiring the booking lock.
  -- This serializes concurrent deliveries for one booking before unique keys are consulted.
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
      RAISE EXCEPTION 'Payment callback identity or amount mismatch' USING ERRCODE = 'IST01';
    END IF;
    RETURN QUERY SELECT v_existing_pay.id, v_existing_pay.status,
      v_existing_pay.commission_amount, v_existing_pay.net_venue_amount, TRUE;
    RETURN;
  END IF;

  IF v_booking.currency <> 'AZN' THEN
    RAISE EXCEPTION 'Unsupported booking currency' USING ERRCODE = '22023';
  END IF;

  -- Do not lose a real provider charge when the customer pays after the hold
  -- expired or after cancellation. Persist it and create a refund request.
  IF v_booking.status = 'HELD' AND
     (v_booking.expires_at IS NULL OR v_booking.expires_at <= NOW()) THEN
    UPDATE bookings SET status = 'EXPIRED', updated_at = NOW() WHERE id = v_booking.id;
    v_booking.status := 'EXPIRED';
  END IF;

  IF v_booking.status = 'HELD' THEN
    IF p_gross_amount <> v_booking.deposit_amount AND p_gross_amount <> (
      SELECT b.total_amount FROM bookings b WHERE b.id = v_booking.id
    ) THEN
      -- A signed provider callback represents a captured charge. Never drop it:
      -- record the real amount and queue a refund, but do not confirm the booking.
      v_refund_reason := 'Captured payment amount did not match the booking payable amount';
    END IF;
  ELSIF v_booking.status IN ('EXPIRED', 'CANCELLED', 'COMPLETED') THEN
    v_refund_reason := 'Payment received for booking in state ' || v_booking.status::text;
  ELSIF v_booking.status = 'CONFIRMED' THEN
    IF p_gross_amount <> (
      SELECT b.total_amount - COALESCE(SUM(
        p.gross_amount - COALESCE((
          SELECT SUM(r.amount) FROM refunds r
           WHERE r.payment_id = p.id AND r.status <> 'REJECTED'
        ), 0)
      ), 0)
        FROM bookings b LEFT JOIN payments p
          ON p.booking_id = b.id AND p.status IN ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED')
       WHERE b.id = v_booking.id
       GROUP BY b.total_amount
    ) THEN
      v_refund_reason := 'Duplicate or excess payment for confirmed booking';
    END IF;
  ELSE
    RAISE EXCEPTION 'Booking is not payable in its current state' USING ERRCODE = 'P0001';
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

  IF v_refund_reason IS NOT NULL THEN
    INSERT INTO refunds (
      id, payment_id, booking_id, amount, reason, status, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), v_pay_id, v_booking.id, p_gross_amount,
      v_refund_reason, 'REQUESTED', NOW(), NOW()
    );
  ELSIF v_booking.status = 'HELD' THEN
    UPDATE bookings
       SET status = 'CONFIRMED', expires_at = NULL, updated_at = NOW()
     WHERE id = v_booking.id;
    v_booking.status := 'CONFIRMED';

    UPDATE availability_calendar
       SET status = 'BOOKED',
           note = 'Booked by ' || v_booking.booking_code,
           updated_at = NOW()
     WHERE hall_id = v_booking.hall_id
       AND date = v_booking.event_date
       AND (v_booking.slot = 'FULL_DAY' OR slot = v_booking.slot);
  END IF;

  RETURN QUERY SELECT v_pay_id, v_booking.status,
    v_comm_amt, v_net_amt, FALSE;
END;
$istag_payment$;

-- Serialize concurrent refund requests for the same payment before checking
-- the aggregate. The row lock alone is not a sufficient explicit contract
-- for this cross-row invariant under concurrent INSERT statements.
CREATE OR REPLACE FUNCTION istag_guard_refund() RETURNS trigger LANGUAGE plpgsql AS $istag_refund$
DECLARE
  v_pay RECORD;
  v_sum NUMERIC(14,2);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('refund:' || NEW.payment_id::text, 0));
  SELECT p.booking_id, p.gross_amount, p.status
    INTO v_pay
    FROM payments p
   WHERE p.id = NEW.payment_id
     FOR UPDATE;

  IF v_pay.booking_id IS DISTINCT FROM NEW.booking_id THEN
    RAISE EXCEPTION 'Refund booking does not match payment' USING ERRCODE = '23514';
  END IF;

  IF NEW.status <> 'REJECTED' THEN
    IF v_pay.status IN ('PENDING', 'FAILED') THEN
      RAISE EXCEPTION 'Cannot refund an unsuccessful payment' USING ERRCODE = '23514';
    END IF;
    SELECT COALESCE(SUM(r.amount), 0)
      INTO v_sum
      FROM refunds r
     WHERE r.payment_id = NEW.payment_id
       AND r.status <> 'REJECTED'
       AND r.id <> NEW.id;
    IF v_sum + NEW.amount > v_pay.gross_amount THEN
      RAISE EXCEPTION 'Refund amount exceeds captured payment' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$istag_refund$;

-- Reconcile payment status after every refund status transition, including rejection.
CREATE OR REPLACE FUNCTION istag_apply_refund_status()
RETURNS trigger
LANGUAGE plpgsql
SET timezone = 'UTC'
AS $istag_refund_status$
DECLARE
  v_refunded NUMERIC(14,2);
BEGIN
  SELECT COALESCE(SUM(r.amount), 0)
    INTO v_refunded
    FROM refunds r
   WHERE r.payment_id = NEW.payment_id
     AND r.status = 'PROCESSED';

  UPDATE payments p
     SET status = CASE
       WHEN v_refunded >= p.gross_amount THEN 'REFUNDED'
       WHEN v_refunded > 0 THEN 'PARTIALLY_REFUNDED'
       ELSE 'SUCCEEDED'
     END::"PaymentStatus",
     updated_at = NOW()
   WHERE p.id = NEW.payment_id;

  RETURN NULL;
END;
$istag_refund_status$;
