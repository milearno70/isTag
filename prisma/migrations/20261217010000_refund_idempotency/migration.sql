-- Make administrative refund creation idempotent across retries and concurrent requests.
ALTER TABLE refunds
  ADD COLUMN idempotency_key VARCHAR(128);

CREATE UNIQUE INDEX refunds_idempotency_key_key
  ON refunds (idempotency_key);
