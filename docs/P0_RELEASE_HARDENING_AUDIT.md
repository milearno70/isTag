# IS-TAG — P0 Release Hardening Audit

**Audit branch:** `feature/p0-release-hardening`  
**Platform and P0 merge:** PR #3, merge commit `225391573356b8bf385e5c8144eaf42f8b2e8ff8` (2026-12-19)  
**Follow-up E2E branch:** `test/playwright-payment-e2e`  
**Audit update:** 2026-12-19  
**Release state:** Merged to `main`; not deployed.

## Scope and evidence

This is a source-level and CI-backed audit, not a claim of live production operation. GitHub Actions run #69 passed on P0 head `4b866979b49d25d789cee80c9778871fe62554d0`: Prisma validation/client generation, PostgreSQL migrations, SQL integrity regression, seed, lint, TypeScript, unit tests, PostgreSQL integration/concurrency tests and production build.

A first Playwright customer/partner/admin suite was added in PR #4. Run [#50475225326](https://github.com/milearno70/isTag/actions/runs/50475225326) passed at head `3c512f353dede02630eb20a2f599d0e3f412b906`, including lint, application typecheck, unit tests, PostgreSQL integration/concurrency tests and browser tests. The current E2E coverage checks basic catalogue/dashboard access and role-based denial; it is not yet full booking/payment workflow coverage.

A separate production deployment baseline is being prepared in PR #5. It includes Compose, Nginx, migration, backup/restore and runbook assets. Do not treat those assets as a completed deployment or restore drill.

## P0 findings

### 1. PostgreSQL persistence

- `apps/web/src/lib/prisma.ts` refuses to return demo persistence in production when `DATABASE_URL` or `PRISMA_PERSISTENCE=true` is missing.
- A source scan covered all 65 `route.ts` files under `apps/web/src/app/api`. 61 explicitly call the persistence gate. The four without a direct gate are the liveness endpoint, logout, OTP request and provider-status endpoint; these do not directly create or mutate business records. Logout delegates to the session store, OTP request uses Redis/SMS, and provider status reads configuration only.
- Partner/admin business routes contain role/authentication checks; public catalogue, availability, quote and partner-application endpoints are intentionally unauthenticated. This source scan and the limited E2E suite do not replace negative authorization tests on every route.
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
- The current Playwright suite verifies basic customer, partner and admin access plus selected cross-role denials.
- Required: automated negative authorization coverage for every partner/admin mutation; cross-tenant IDOR attempts must return 403/404 and must not mutate data.
- OTP request/verify still needs parallel verification, resend throttling, lockout, expired-code and session-revocation tests.

### 5. Automated browser testing

- Vitest unit and PostgreSQL integration/concurrency suites pass on the current E2E branch.
- Playwright is now configured for customer, partner and admin browser projects, with CI coverage passing for the initial catalogue/dashboard and role-access scenarios.
- Remaining: real customer booking/cancellation/waitlist flows, partner table/opening-hours management and check-in, admin venue verification/refund flows, and mobile viewport coverage.

### 6. Production infrastructure

- The existing development Compose defines persistent PostgreSQL and Redis volumes; Redis uses AOF and `noeviction`.
- `/api/ready` checks PostgreSQL, Redis, live payment/SMS provider modes, webhook secret, HTTPS APP_URL, CRON_SECRET and OTP secret.
- PR #5 adds a production Compose topology, private data network, Nginx TLS reverse proxy, separate Prisma migration image, production env template, non-root app container, backup/restore scripts and deployment runbook.
- Compose config validation and shell-script validation have passed on an earlier PR #5 commit. Docker image builds must pass on the latest head before merge.
- Required after merge and before launch: live provider tests, PostgreSQL backup/restore drill, Redis recovery test, off-host encrypted backup, monitoring/alerts, deployment rollback and production smoke tests.

## P0 completion checklist

- [x] Merge the platform upgrade and P0 cancellation-race fix into `main`.
- [x] Add initial Playwright customer/partner/admin access tests and pass them in CI.
- [ ] Finish exhaustive API route/method persistence and authorization audit.
- [ ] Confirm OTP user/session persistence and revocation behaviour.
- [ ] Expand E2E to actual booking, cancellation, partner operations and admin verification/refund.
- [ ] Run payment provider sandbox and webhook replay/refund tests.
- [ ] Complete production Compose image build validation on the latest PR #5 head.
- [ ] Perform backup/restore and Redis recovery drills.
- [ ] Complete production smoke tests after real infrastructure and credentials exist.

## Release decision

**Not production-ready yet.** The platform and P0 hardening are on `main`, and the initial E2E coverage passes. Live provider verification, exhaustive authorization tests, full booking/payment browser workflows, infrastructure validation and operational recovery evidence remain release gates.

No live provider transaction, production deployment, destructive database operation or production-secret change has been performed.
