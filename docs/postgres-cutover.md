# PostgreSQL cutover and operations

## Runtime configuration

Set these values in the deployment environment, never in committed files:

- `DATABASE_URL`: PostgreSQL connection string.
- `PRISMA_PERSISTENCE=true`: enables PostgreSQL-backed API and server-rendered reads. Keep this false until migrations, seed policy, and deployment checks have been completed.
- `REDIS_URL`: Redis connection for OTP verification and short-lived reservation locks.
- `PAYMENT_WEBHOOK_SECRET`: required for the generic HMAC webhook.
- Epoint: `EPOINT_PUBLIC_KEY` and `EPOINT_PRIVATE_KEY`, or Stripe: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
- `CRON_SECRET`: a random secret of at least 32 bytes for the internal maintenance endpoint.

Do not run the demo seed against production data. Use `npx prisma migrate deploy` for schema changes.

## Scheduled booking lifecycle

The endpoint `POST /api/v1/internal/maintenance` runs:

- `istag_expire_held_bookings()` to release expired holds.
- `istag_complete_past_bookings()` to mark confirmed bookings as completed after their event date has passed in Asia/Baku.

The GitHub Actions workflow `booking-maintenance.yml` is configured for every 15 minutes. GitHub only activates scheduled workflows from the repository default branch, so merge this workflow to the default branch before relying on it. Configure repository Actions secrets:

- `ISTAG_CRON_URL`: public application origin, without a trailing slash.
- `CRON_SECRET`: the same secret configured in the application environment.

The scheduled workflow is skipped until both secrets exist.

## Operational limitations

- Refunds are recorded as `REQUESTED`; the payment-provider refund execution and reconciliation step still requires provider-specific integration.
- Cancellation refund policy remains a business decision and is not inferred by the database.
- Commission defaults differ between the legacy mock store (8%) and PostgreSQL (10%). Confirm the business policy and configure venue commission before enabling production persistence.
- Redis remains responsible for OTP state and reservation locks; PostgreSQL stores user sessions as SHA-256 token hashes. Existing Redis-only sessions are not migrated, so users will need to sign in again after enabling PostgreSQL sessions.
- Staff and admin authorization is enforced by API role checks; SQL reporting views are not a substitute for authorization.
