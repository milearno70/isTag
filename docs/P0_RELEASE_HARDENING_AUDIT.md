# IS-TAG — P0 Release Hardening Audit

**P0 platform merge:** PR #3, merge commit `225391573356b8bf385e5c8144eaf42f8b2e8ff8`  
**Production baseline merge:** PR #5, merge commit `210963c68e151c5eb8bc11271661fafdc5fe29d4`  
**Initial role-based E2E merge:** PR #4, merge commit `fffa3a647d879800d4a96d3926228611bf3db16b`  
**Booking lifecycle E2E merge:** PR #7, merge commit `c0538a9cc18e03d6b985aeec22b95fd57923e225`  
**Audit update:** 2026-12-19  
**Release state:** Platform, P0 hardening, initial role-based E2E, customer booking lifecycle E2E and production deployment baseline are on `main`; not deployed.

## Scope and evidence

This is a source-level and CI-backed audit, not a claim of live production operation.

- P0 GitHub Actions run #69 passed on head `4b866979b49d25d789cee80c9778871fe62554d0`: Prisma validation/client generation, PostgreSQL migrations, SQL integrity regression, seed, lint, TypeScript, unit tests, PostgreSQL integration/concurrency tests and production build.
- Initial Playwright run [#50475473415](https://github.com/milearno70/isTag/actions/runs/50475473415) passed at head `85f3b38927ce28735cde946bb614ab76bcf2656e`, including customer, partner and admin browser projects, lint, application typecheck, unit tests and PostgreSQL integration/concurrency tests.
- Booking lifecycle Playwright run [#50476611476](https://github.com/milearno70/isTag/actions/runs/50476611476) passed at head `d1e91a071a679ba899da0ad0044002f499851770`. It creates a real table reservation in a disposable PostgreSQL database, verifies QR token issuance, idempotency replay, idempotency-key conflict, overlapping-table conflict, cancellation and persisted cancelled status.
- Production configuration run [#50475259216](https://github.com/milearno70/isTag/actions/runs/50475259216) passed at head `e07d44ae32e72c9b655e0b21c7ca7262d794c207`: shell syntax, ShellCheck, Docker Compose configuration validation and builds for the production app and migration images.
- Database integration run [#50476615460](https://github.com/milearno70/isTag/actions/runs/50476615460) and production configuration run [#50476615439](https://github.com/milearno70/isTag/actions/runs/50476615439) passed on the same booking-E2E head.

These results validate CI/test environments. They do not prove live SMS/payment delivery, a production deployment, a successful restore drill or operational monitoring.

## P0 findings

### 1. PostgreSQL persistence

- `apps/web/src/lib/prisma.ts` refuses to return demo persistence in production when `DATABASE_URL` or `PRISMA_PERSISTENCE=true` is missing.
- A source scan covered all 65 `route.ts` files under `apps/web/src/app/api`. 61 explicitly call the persistence gate. The four without a direct gate are the liveness endpoint, logout, OTP request and provider-status endpoint; these do not directly create or mutate business records. Logout delegates to the session store, OTP request uses Redis/SMS, and provider status reads configuration only.
- Partner/admin business routes contain role/authentication checks; public catalogue, availability, quote and partner-application endpoints are intentionally unauthenticated. This source scan and the current E2E suite do not replace negative authorization tests on every route.
- Legacy route handlers retain mock branches for local demo mode. This is acceptable only while production is forced to use PostgreSQL.
- OTP challenge and session state are Redis-backed; user/profile persistence and session revocation still need explicit verification.
- Remaining: complete a route/method authorization and persistence matrix for every handler, including nested partner/admin routes. Verify that no production path writes to mock storage.

### 2. Table reservation cancellation race — fixed

File: `apps/web/src/app/api/v1/table-reservations/[reservationId]/cancel/route.ts`.

The final conditional update rechecks both the previously-read status and `startsAt > now`, preventing a stale request from cancelling a reservation after it has started. A route-level regression test covers the compare-and-set/time predicate and conflict path. The fix is included in PR #3 on `main`.

### 3. Payments and refunds

- Stripe and Epoint signature-verification paths exist in `apps/web/src/app/api/v1/payments/webhook/route.ts`.
- Prisma payment confirmation uses `confirmPrismaPayment` and database idempotency in `prismaRepository.ts`.
- Epoint refund remains manual; no live provider credentials or real provider transaction have been exercised.
- Failed Stripe async-payment callbacks need verification that expiry/maintenance releases the hold and the customer-facing state is unambiguous.
- Table reservations currently have no deposit/payment workflow.
- Required: provider sandbox checkout, signature rejection, duplicate webhook replay, amount/currency mismatch, partial/full refund and provider reconciliation tests.

### 4. Authentication and authorization

- `getRequestAppUser` resolves OTP session users and maps Firebase-authenticated phone numbers to database-owned roles when PostgreSQL persistence is enabled.
- Partner table/opening-hour routes check partner role and ownership/staff membership.
- Partner/admin legacy routes use `requireRole`.
- Playwright verifies basic customer, partner and admin access plus selected cross-role denials.
- Required: automated negative authorization coverage for every partner/admin mutation; cross-tenant IDOR attempts must return 403/404 and must not mutate data.
- OTP request/verify still needs parallel verification, resend throttling, lockout, expired-code and session-revocation tests.

### 5. Automated browser testing

- Vitest unit and PostgreSQL integration/concurrency suites pass.
- Playwright is configured for customer, partner and admin browser projects.
- Customer E2E now creates a real table reservation, checks QR token issuance, idempotent replay and conflicting-key rejection, verifies an overlapping reservation is blocked, cancels the reservation and confirms the database-backed cancelled state.
- Remaining: waitlist offer/acceptance/expiry, partner table/opening-hours management and check-in, admin venue verification/refund flows, mobile viewport and accessibility coverage.

### 6. Production infrastructure

- The development Compose defines persistent PostgreSQL and Redis volumes; Redis uses AOF and `noeviction`.
- `/api/ready` checks PostgreSQL, Redis, live payment/SMS provider modes, webhook secret, HTTPS APP_URL, CRON_SECRET and OTP secret.
- PR #5 is merged and adds a production Compose topology, private data network, Nginx TLS reverse proxy, separate Prisma migration image, production env template, non-root app container, backup/restore scripts and deployment runbook.
- Production Compose configuration, shell scripts and both Docker image builds pass CI.
- The backup script creates and validates a local dump and checksum; it does not encrypt or upload backups. No backup restore drill or Redis recovery drill has been performed.
- Required before launch: live provider tests, encrypted off-host backups, restore and Redis recovery drills, monitoring/alerts, deployment rollback and production smoke tests.

## P0 completion checklist

- [x] Merge the platform upgrade and P0 cancellation-race fix into `main`.
- [x] Add customer/partner/admin Playwright access tests and pass them in CI.
- [x] Add customer table booking, idempotency replay/conflict, overlap protection and cancellation E2E.
- [x] Add and CI-validate the production Compose topology, migration image and app image.
- [x] Add backup/restore scripts and production deployment runbook.
- [ ] Finish exhaustive API route/method persistence and authorization audit.
- [ ] Confirm OTP user/session persistence and revocation behaviour.
- [ ] Add waitlist lifecycle, partner table management/check-in and admin verification/refund E2E.
- [ ] Run payment provider sandbox and webhook replay/refund tests.
- [ ] Perform backup/restore and Redis recovery drills.
- [ ] Complete production smoke tests after real infrastructure and credentials exist.

## Additional release-gate work prepared on `test/production-release-gates`

The following code and CI changes extend the baseline described above. They are pending CI validation and merge:

- Customer waitlist E2E now exercises the full `WAITING -> OFFERED -> ACCEPTED` lifecycle: a real PostgreSQL table booking is cancelled by its owning partner, the oldest eligible waitlist customer receives the held table, and the customer accepts the offer.
- Partner E2E covers table create/update/deactivate, opening-hours update, QR check-in, duplicate QR rejection, and cross-tenant denial for a partner who does not own the venue.
- Admin E2E covers invalid rejection reasons, pending-venue approval, refund-request idempotency/conflict handling and the manual-settlement guard for the seeded non-Stripe payment.
- Session E2E verifies logout invalidates the persisted session.
- OTP helper tests cover concurrent attempt limits, atomic one-time challenge consumption, expiry and session revocation.
- `scripts/check-api-authorization.mjs` discovers exported HTTP methods in all API route files. Each handler must contain a recognized auth/role/tenant/session/signature/cron guard or be explicitly documented in `docs/API_AUTHORIZATION_MATRIX.md`. OTP, logout and payment webhook special controls are checked separately. This static scan is a regression guard, not a proof of resource-level authorization.
- PostgreSQL backup scripts now support age encryption, off-site rclone upload, remote checksum verification and encrypted restore. The private age identity remains outside the production host.
- Production configuration CI now performs an age encryption round-trip and a Redis AOF container-restart recovery smoke test.

These checks still do not perform a live Stripe/Epoint transaction, deliver a real SMS, test an actual object-storage account, restore a production PostgreSQL volume, or validate a real VPS deployment. Those remain infrastructure/provider release gates.

## Release decision

**Not production-ready yet.** The platform, P0 hardening, initial role-based and customer booking E2E, and production deployment baseline are on `main`, with CI passing. Live provider verification, exhaustive authorization tests, waitlist/partner/admin E2E, off-host backup/recovery evidence and real infrastructure smoke tests remain release gates.

No live provider transaction, production deployment, destructive database operation or production-secret change has been performed.
