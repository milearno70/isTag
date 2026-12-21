-- Stable keyset pagination for partner and customer table-reservation history.
CREATE INDEX "table_reservations_venue_calendar_cursor_idx"
  ON "table_reservations" ("venue_id", "reservation_date", "starts_at", "id");
CREATE INDEX "table_reservations_customer_calendar_cursor_idx"
  ON "table_reservations" ("user_id", "reservation_date", "starts_at", "id");
