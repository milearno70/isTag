# PostgreSQL cutover and operations

## Runtime configuration

Set these values in the deployment environment, never in committed files:

- `DATABASE_URL`: PostgreSQL connection string.
- `PRISMA_PERSISTENCE=true`: mandatory in production. The application fails closed rather than falling back to mock/in-memory persistence if PostgreSQL persistence is disabled or `DATABASE_URL` is missing.
- `REDIS_URL`: mandatory in production for OTP challenges, resend throttling, and distributed short-lived coordination. Production does not fall back to process-local memory.
- `APP_URL`: trusted public application origin, HTTPS only, with no path/query/fragment. Payment callback URLs never trust forwarded-host headers.
- `PAYMENT_PROVIDER`: explicitly set to `epoint` or `stripe` in production. Sandbox is development/test only.
- Epoint: `EPOINT_PUBLIC_KEY` and `EPOINT_PRIVATE_KEY`.
- Stripe: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Stripe is not enabled unless both are present.
- `SMS_PROVIDER`: explicitly set to `twilio_verify`, `twilio`, or `webhook` in production. Sandbox is development/test only.
- Twilio Verify: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID`.
- Twilio SMS: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, and `OTP_HMAC_SECRET` with at least 32 bytes. Webhook SMS also requires `SMS_WEBHOOK_URL` (HTTPS) and `SMS_WEBHOOK_TOKEN`.
- `CRON_SECRET`: random secret of at least 32 bytes for the internal maintenance endpoint.
- `PAYMENT_WEBHOOK_SECRET`: only required when using the generic HMAC webhook adapter; its signature must be an HMAC-SHA256 digest, never the raw secret.

Check `GET /api/ready` after configuring the environment. It returns HTTP 200 only when PostgreSQL, Redis, payment, SMS, HTTPS origin, and maintenance configuration are ready. It intentionally does not expose credentials.

Do not run the demo seed against production data. Use `npx prisma migrate deploy` for schema changes. Never enable production persistence before the database backup, migrations, seed policy, and environment variables are verified.
## Scheduled booking lifecycle

The endpoint `POST /api/v1/internal/maintenance` runs:

- `istag_expire_held_bookings()` to release expired holds.
- `istag_complete_past_bookings()` to mark confirmed bookings as completed after their event date has passed in Asia/Baku.

The GitHub Actions workflow `booking-maintenance.yml` is configured for every 15 minutes. GitHub only activates scheduled workflows from the repository default branch, so merge this workflow to the default branch before relying on it. Configure repository Actions secrets:

- `ISTAG_CRON_URL`: public application origin, without a trailing slash.
- `CRON_SECRET`: the same secret configured in the application environment.

The scheduled workflow is skipped until both secrets exist.

## Operational limitations

- Automated CI covers Prisma validation/generation, migrations, seed, SQL integrity, PostgreSQL concurrency, unit tests, typecheck, lint, production build, and repository integration tests. Browser-based Playwright end-to-end coverage and a live-provider payment test still need to be performed in staging.
- Stripe refunds are sent through the Stripe Refunds API with a stable per-refund idempotency key. Admin refund creation requires an `Idempotency-Key` header (8-128 characters), persisted under a unique database index; repeating the same key and payload returns the original refund, while reusing it with different data returns `409`. Successful provider responses are persisted as `PROCESSED`; ambiguous network outcomes remain `REQUESTED` and can be retried through `POST /api/v1/admin/refunds/{refundId}/process` without creating a second refund. Epoint refunds remain `REQUESTED` for manual processing because the current merchant integration stores the original transaction ID but not a refund-capable saved-card token; do not treat an Epoint request as a completed cash refund.
- Cancellation refund policy remains a business decision and is not inferred by the database.
- Commission defaults differ between the legacy mock store (8%) and PostgreSQL (10%). Confirm the business policy and configure venue commission before enabling production persistence.
- Redis remains responsible for OTP state and reservation locks; PostgreSQL stores user sessions as SHA-256 token hashes. Existing Redis-only sessions are not migrated, so users will need to sign in again after enabling PostgreSQL sessions.
- Staff and admin authorization is enforced by API role checks; SQL reporting views are not a substitute for authorization.
