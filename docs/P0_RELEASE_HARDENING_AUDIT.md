# IS-TAG — P0 Release Hardening Audit

**Audit branch:** `feature/p0-release-hardening`  
**Audited implementation base:** `feature/restaurant-platform-upgrades` at `ad150c8bcdedb0ec5b7327af3311c8f61e794b65`  
**Audit date:** 2026-12-17  
**Release state:** Not merged; not deployed.

## Scope and evidence

This is a source-level audit of the current restaurant-platform implementation. It is not a claim that the application was executed locally or tested in a real browser. The existing GitHub Actions run #65 passed for base commit `ad150c8` (Prisma validation, migrations, SQL integrity, seed, lint, TypeScript, unit tests, PostgreSQL integration/concurrency tests and production build).

## P0 findings

### 1. PostgreSQL persistence

- `apps/web/src/lib/prisma.ts` correctly refuses to return demo persistence in production when `DATABASE_URL` or `PRISMA_PERSISTENCE=true` is missing.
- A source scan covered all 65 `route.ts` files under `apps/web/src/app/api`. 61 explicitly call the persistence gate. The four without a direct gate are the liveness endpoint, logout, OTP request, and provider-status endpoint; these do not directly create or mutate business records. Logout delegates to the session store, OTP request uses Redis/SMS, and provider status reads configuration only.
- Partner/admin business routes in the scan contain role/authentication checks; public catalogue, availability, quote and partner-application endpoints are intentionally unauthenticated. This source scan is not a substitute for negative authorization tests on every route.
- Several legacy route handlers retain mock branches for local demo mode. This is acceptable only while production is forced to use PostgreSQL.
- OTP challenge and session state are Redis-backed; user/profile persistence must be verified separately from the OTP challenge store.
- Remaining release task: complete a route-by-route matrix for every handler under `apps/web/src/app/api`, including every HTTP method and all nested partner/admin leaf routes. Verify that no production code path writes to mock storage.

### 2. Table reservation cancellation race — fixed in this branch

File: `apps/web/src/app/api/v1/table-reservations/[reservationId]/cancel/route.ts`.

The original implementation checked the reservation's start time before issuing an `updateMany`, but the database update did not repeat the time predicate. If the start time passed between the read and update, a stale request could still cancel a reservation after it had started.

The update now uses the previously-read status as a compare-and-set condition and requires `startsAt > now` at the database write. A route-level regression test asserts both predicates and the conflict response when the conditional update affects zero rows. This makes the final write authoritative under a concurrent status/time change. CI is running for the hardening branch.

### 3. Payments and refunds

- Stripe and Epoint signature-verification paths exist in `apps/web/src/app/api/v1/payments/webhook/route.ts`.
- Prisma payment confirmation uses `confirmPrismaPayment` and database idempotency in `prismaRepository.ts`.
- Epoint refund remains manual; no live provider credentials or real provider transaction were exercised in this source audit.
- Failed Stripe async-payment callbacks do not perform a database state transition in the Prisma branch; confirm that expiry/maintenance releases the hold and that the customer-facing state is unambiguous.
- Table reservations currently have no deposit/payment workflow.
- Required: sandbox checkout, signature rejection, duplicate webhook replay, amount/currency mismatch, partial/full refund, and provider reconciliation tests.

### 4. Authentication and authorization

- `getRequestAppUser` resolves OTP session users and maps Firebase-authenticated phone numbers to database-owned roles when PostgreSQL persistence is enabled.
- Partner table/opening-hour routes check PARTNER role and ownership/staff membership.
- Partner/admin legacy routes use `requireRole`.
- Required: automated authorization coverage for every new and existing partner/admin mutation route; verify cross-tenant IDOR attempts return 403/404 and do not mutate data.
- OTP request/verify uses Redis state and attempt counters. Required: parallel OTP verification, resend throttling, lockout, expired code and session revocation tests.

### 5. Automated browser testing

- The repository currently has Vitest unit and PostgreSQL integration/concurrency suites.
- No Playwright package, Playwright configuration or browser E2E suite was found in the implementation branch.
- Required: browser-level customer booking/cancellation/waitlist, partner table management/check-in, admin verification/refund, and mobile viewport flows. Do not claim E2E coverage until these execute in CI.

### 6. Production infrastructure

- Docker Compose defines persistent PostgreSQL and Redis volumes and Redis `appendonly yes` with `noeviction`.
- `/api/ready` checks PostgreSQL, Redis, live payment/SMS provider modes, webhook secret, HTTPS APP_URL, CRON_SECRET and OTP secret.
- Required: automated PostgreSQL backup and restore drill, Redis recovery test, deployment migration/rollback procedure, log/alert checks and production smoke tests.
- A readiness endpoint is not a substitute for backup/restore or deployment verification.

## P0 completion checklist

- [ ] Finish exhaustive API route/method persistence audit.
- [ ] Confirm OTP user creation/session persistence against PostgreSQL and session revocation.
- [ ] Verify all partner/admin tenant boundaries with automated tests.
- [ ] Run payment provider sandbox and webhook replay tests.
- [ ] Add Playwright E2E for critical customer, partner and admin flows.
- [ ] Add backup/restore and production smoke-test evidence.
- [ ] Re-run the full CI suite on this branch after each hardening change.

## Release decision

**Not production-ready yet.** The current code has a strong PostgreSQL and concurrency test foundation, but browser E2E, exhaustive authorization/persistence coverage, provider sandbox verification and backup/restore evidence remain release gates.

No merge, deployment, destructive database operation or production-secret change was performed.
