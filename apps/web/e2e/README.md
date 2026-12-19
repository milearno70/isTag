# E2E test suite

The Playwright suite runs against an isolated PostgreSQL database and a local Next.js server. It creates short-lived session cookies for the seeded customer, venue partner, and super-admin accounts. It never logs in through a production SMS provider and must not be pointed at production.

## Local run

From the repository root, configure a dedicated test database and Redis instance, then run:

```bash
npm ci
npm install --no-save --package-lock=false @playwright/test
npx playwright install chromium
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```

Set `DATABASE_URL`, `REDIS_URL`, `PRISMA_PERSISTENCE=true`, `NODE_ENV=development`, `SMS_PROVIDER=sandbox`, `PAYMENT_PROVIDER=sandbox`, and `OTP_HMAC_SECRET` before starting the tests.

```bash
npx playwright test --config=apps/web/playwright.config.ts
```

## Coverage

- Customer: catalogue browsing, reservation page rendering, and denial of partner/admin APIs.
- Partner: partner dashboard, access to owned venues, and denial of admin payment/refund APIs.
- Admin: admin dashboard, venue/payment/refund listing, and role recognition.
- Payment webhook route tests: invalid signature, required payment fields, and stable provider-event idempotency key on webhook redelivery.
- Refund route tests: admin-only access, idempotency-key requirement, malformed amounts, refund creation, provider reconciliation states, and manual-provider conflict.
- Existing PostgreSQL repository integration tests additionally exercise duplicate payment confirmation, Stripe refund timeout/retry, partial-refund accounting, refund idempotency replay, and conflicting idempotency-key reuse.

The Playwright project stores generated browser authentication state under `apps/web/e2e/.auth/`; this directory is ignored by Git.
