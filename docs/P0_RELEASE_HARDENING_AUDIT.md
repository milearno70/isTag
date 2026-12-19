# IS-TAG — P0 Release Hardening Audit

**P0 platform merge:** PR #3, merge commit `225391573356b8bf385e5c8144eaf42f8b2e8ff8`  
**Production baseline merge:** PR #5, merge commit `210963c68e151c5eb8bc11271661fafdc5fe29d4`  
**Initial role-based E2E merge:** PR #4, merge commit `fffa3a647d879800d4a96d3926228611bf3db16b`  
**Booking lifecycle E2E merge:** PR #7, merge commit `c0538a9cc18e03d6b985aeec22b95fd57923e225`  
**External production gates merge:** PR #11, merge commit `5ba857ba08c8a6cd2a82d40292b8b0c145967d4f`  
**Extended E2E/security/recovery merge:** PR #12, merge commit `b1ed5155316515361a0af261b255b81c0ad0c810`  
**Audit update:** 2026-12-19  
**Release state:** Application and production-readiness code are on `main`; no production infrastructure or live provider has been provisioned.

## Scope and evidence

This is a source-level and CI-backed audit, not a claim of live production operation.

- PR #11 required checks passed on head `b21ba510529ecd9ddbbb265e9bd7e9dc10fc74a9`: production configuration, PostgreSQL/database integration, Playwright E2E and platform validation.
- PR #12 required checks passed on head `11643a5560cf2117d1876984cc7fd6bbd74db676`: production configuration, PostgreSQL/database integration, Playwright E2E and platform validation.
- Earlier customer booking lifecycle E2E [run #50476611476](https://github.com/milearno70/isTag/actions/runs/50476611476) passed with a real table reservation in a disposable PostgreSQL database, QR token issuance, idempotency replay/conflict, overlap protection and cancellation.
- The merge of PR #12 triggered a fresh set of workflows on the new `main` commit. Confirm those runs are green before treating the current main head as validated.
- CI runs validate disposable test environments. They do not prove live SMS/payment delivery, a production deployment, an actual off-site storage account, a production restore drill or operational monitoring.

## P0 findings

### 1. PostgreSQL persistence and API authorization

- `apps/web/src/lib/prisma.ts` refuses demo persistence in production when `DATABASE_URL` or `PRISMA_PERSISTENCE=true` is missing.
- The API authorization matrix is documented in `docs/API_AUTHORIZATION_MATRIX.md`.
- `scripts/check-api-authorization.mjs` discovers exported HTTP methods in every API `route.ts`. Each handler must contain a recognized authentication/role/tenant/session/signature/cron guard or be explicitly allowlisted. Special OTP, logout and payment-webhook controls are checked separately.
- This static scan is a regression tripwire, not proof that every handler applies the correct resource-level ownership predicate. Runtime tests cover selected customer ownership, partner cross-tenant denial, QR check-in authorization and admin operations.
- Legacy handlers retain mock branches for local demo mode. Production must remain forced onto PostgreSQL; no production path may fall back to mock storage.
- OTP challenge/session state is Redis-backed. OTP helper tests cover concurrent attempt limits, atomic one-time challenge consumption, expiry and session revocation. Live SMS delivery and provider outage behaviour still require a real provider test.

### 2. Table and hall reservations

- Event/hall reservations and restaurant table reservations use separate models and flows.
- PostgreSQL constraints and concurrency tests protect overlapping table reservations and capacity.
- Customer E2E covers table booking, QR token issuance, idempotency replay and conflict, overlap rejection and cancellation.
- Waitlist E2E covers `WAITING -> OFFERED -> ACCEPTED`.
- Partner E2E covers table create/update/deactivate, opening-hours update, QR check-in, duplicate QR rejection and cross-tenant denial.
- Table reservations currently do not take deposits. If deposits are a business requirement, implement and test the payment/hold lifecycle before enabling them. Hall/event payment flows still require provider sandbox verification.

### 3. Payments and refunds

- Stripe and Epoint signature-verification paths exist in `apps/web/src/app/api/v1/payments/webhook/route.ts`.
- Prisma payment confirmation uses database idempotency.
- Admin E2E covers refund-request idempotency/conflict and the manual-settlement guard for a seeded non-Stripe payment.
- Epoint refund settlement remains manual. No live Stripe/Epoint credentials or real provider transaction have been exercised.
- Before launch, run provider sandbox checkout, failed/declined payment, invalid signature, duplicate/replayed callback, amount/currency mismatch, full/partial refund and provider reconciliation tests.
- Confirm failed asynchronous payment callbacks and maintenance expiry leave reservations in a clear customer-facing state.

### 4. Authentication and authorization

- OTP session resolution maps authenticated identities to database-owned roles when PostgreSQL persistence is enabled.
- The authorization matrix and static CI audit cover all exported route methods.
- Playwright covers customer, partner and admin roles; partner cross-tenant attempts; QR check-in; admin venue approval; and persisted logout/session revocation.
- OTP helper tests cover concurrency, expiry, bounded attempts and one-time challenge consumption.
- The remaining assurance is a human security review of resource-level authorization and live SMS/provider behaviour. Do not treat a source-level guard match as a substitute for checking tenant ownership in each query/update.

### 5. Browser, integration and recovery tests

- Vitest unit tests and PostgreSQL integration/concurrency tests run in CI.
- Playwright customer, partner and admin projects are configured.
- E2E now covers customer booking lifecycle and waitlist acceptance; partner table/opening-hours management and QR check-in; admin venue approval and refund-request handling; and session logout.
- Mobile viewport, accessibility and broader real-device/browser coverage should be completed before a public launch.
- Production configuration CI validates Docker Compose and image builds, an age encryption round-trip and Redis AOF container-restart recovery.
- These are CI recovery checks, not proof that the real production volume can be restored.

### 6. Production infrastructure and operations

- `docker-compose.production.yml` defines the app, Nginx TLS reverse proxy, private PostgreSQL/Redis data network and a separate migration image. PostgreSQL and Redis have no public host ports.
- `/api/ready` checks dependencies and required production configuration.
- PostgreSQL backup scripts support age encryption, rclone off-site upload, remote verification and encrypted restore. The private age identity must remain outside the VPS.
- PR #11 adds HTTPS health/readiness smoke checks, a manually triggered staging release-gates workflow, a conservative read-only k6 test and five-minute GitHub uptime monitoring with incident issue creation/recovery.
- Actual object-storage credentials, encrypted remote backup, production-volume restore, Redis production recovery, Cloudflare/TLS, firewall, rollback and alert delivery have not been exercised because no production environment has been provisioned.
- The single-VPS design is a launch baseline, not high availability. Reassess managed database/cache, multiple app instances and disaster recovery as traffic and recovery objectives grow.

## Release checklist

- [x] Platform and P0 booking/concurrency hardening merged to `main`.
- [x] PostgreSQL persistence, migrations and integration/concurrency CI.
- [x] Customer, partner and admin Playwright role coverage.
- [x] Customer table booking lifecycle, idempotency and overlap protection E2E.
- [x] Waitlist lifecycle E2E.
- [x] Partner table/opening-hours/QR check-in and cross-tenant E2E.
- [x] Admin venue approval and refund-request E2E.
- [x] OTP/session helper tests and API authorization static regression audit.
- [x] Production Docker Compose, Nginx and migration image baseline.
- [x] Encrypted/off-site backup and restore tooling; Redis AOF CI recovery smoke test.
- [x] Staging smoke/load workflow and production uptime monitoring workflow.
- [ ] Verify all required CI runs are green on the latest `main` commit.
- [ ] Complete human review of resource-level authorization and privacy/data-retention behaviour.
- [ ] Execute Stripe or Epoint sandbox transactions, webhook replay/rejection and refund tests.
- [ ] Deliver OTP to authorized test numbers using the selected live SMS provider.
- [ ] Provision domain, VPS, Cloudflare zone, TLS certificate and production secrets.
- [ ] Configure real encrypted object storage; run and record an isolated PostgreSQL restore drill and Redis recovery drill.
- [ ] Verify firewall, DNS, HTTPS Full (strict), monitoring notifications and incident recovery.
- [ ] Complete mobile/accessibility smoke tests, legal/privacy disclosures and customer cancellation/refund terms.
- [ ] Perform staging load test, production smoke test and documented rollback rehearsal.

## Release decision

**Not production-ready for public launch yet.** The repository now contains a substantially complete application, database, automated test suite and deployment baseline. The remaining blockers are predominantly external operational gates (live payment/SMS providers, domain/VPS/Cloudflare, real off-site backup/restore and monitoring) plus final security, mobile/accessibility and release acceptance checks.

No live provider transaction, production deployment, destructive production database operation or production-secret change has been performed.
