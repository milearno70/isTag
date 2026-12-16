CREATE OR REPLACE FUNCTION istag_complete_past_bookings()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_completed INTEGER := 0;
BEGIN
  UPDATE bookings
  SET status = 'COMPLETED',
      updated_at = NOW()
  WHERE status = 'CONFIRMED'
    AND event_date < (NOW() AT TIME ZONE 'Asia/Baku')::date;

  GET DIAGNOSTICS v_completed = ROW_COUNT;
  RETURN v_completed;
END;
$$;

CREATE INDEX IF NOT EXISTS bookings_confirmed_event_date_idx
  ON bookings (event_date)
  WHERE status = 'CONFIRMED';
