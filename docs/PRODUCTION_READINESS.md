# IS-TAG Production Readiness Report

**Assessment date:** 2026-12-21  
**Assessed commit:** `8d94f54530a145018ff575b127f82964ba0129c4`  
**Decision:** **NOT PRODUCTION READY — staging/pilot preparation only.**

## 1. Readiness summary

The repository contains a credible deployment baseline and successful automated CI evidence. It does not contain evidence that production infrastructure, live provider accounts, off-site backup storage or an authorized restaurant pilot have been provisioned and tested.

## 2. Acceptance gates

| Gate | Status | Evidence | Remaining action |
|---|---|---|---|
| Functional integrity | PARTIALLY COMPLETED | Customer table booking, event/hall reservation, waitlist, cancellation, QR and partner/admin E2E workflows are present in CI. PostgreSQL constraints and concurrency tests are present. | Fix same-key table reservation race; add waitlist duplicate join/re-offer tests; verify all customer/partner workflows against staging data. |
| Security | PARTIALLY COMPLETED | API authorization matrix/static scan, role/tenant E2E, webhook signature tests, OTP and database integrity controls. | Human route-by-route tenant review, penetration test, provider sandbox replay tests and log/secret review. |
| Reliability | PARTIALLY COMPLETED | Additive Prisma migrations, database CI, backup/restore scripts, encrypted backup round-trip CI, Redis AOF recovery check. | Real staging restore drill, off-host backup, RPO/RTO measurement and production monitoring. |
| User experience | PARTIALLY COMPLETED | Responsive Next.js UI and customer/partner/admin Playwright suites. | Physical-device coverage, keyboard/screen-reader review, accessibility audit, error/empty state and camera QR scanner validation. |
| Commercial readiness | BLOCKED | Partner onboarding, analytics, profile verification and commission fields exist. | Agree pricing/commission policy, support operations, refund/cancellation policies and restaurant partner contracts. |
| Real-world validation | BLOCKED | No authorized restaurant pilot or real transaction evidence in the reviewed repository. | Onboard at least one consenting restaurant; run real reservation operations with authorized participants and document feedback. |

## 3. CI evidence

The following workflows succeeded on the audited main commit `8d94f54530a145018ff575b127f82964ba0129c4` on 2026-12-19:

| Workflow | Run ID | Result |
|---|---:|---|
| Database integration checks | 50483737433 | Success |
| Production configuration validation | 50483737450 | Success |
| Restaurant Platform Validation | 50483737437 | Success |
| Playwright E2E | 50483737409 | Success |

The Playwright workflow reports customer, partner and admin browser tests. Database CI provisions PostgreSQL and runs Prisma validation/generation, migrations, seed, SQL integrity/concurrency, lint, typecheck, unit/integration tests and production build as configured in the workflow.

These are disposable CI environments. They do not verify live provider credentials, production data, public DNS/TLS, off-site backup storage or real-world restaurant workflows.

## 4. Deployment architecture status

Implemented repository assets:
- Production Compose with PostgreSQL and Redis on a private internal data network.
- Next.js application container and separate Prisma migration image.
- Nginx TLS reverse-proxy configuration.
- Health and readiness endpoints.
- Environment template with required production variables.
- PostgreSQL backup and restore scripts.
- Scheduled booking maintenance and uptime workflow definitions.

Not verified externally:
- VPS, DNS zone, Cloudflare proxy and origin certificate.
- Production HTTPS origin and firewall rules.
- Live Stripe or Epoint merchant credentials and webhook endpoint.
- Live SMS/OTP provider and Azerbaijan destination delivery.
- External object storage and off-host encrypted backup.
- Real restore from an off-host backup.
- External alert routing/error tracking.
- Load/performance test against production-like infrastructure.

## 5. Mandatory configuration and launch checks

Before staging is considered ready:
1. Configure `DATABASE_URL`, `PRISMA_PERSISTENCE=true`, `REDIS_URL`, `APP_URL`, `OTP_HMAC_SECRET`, `CRON_SECRET`.
2. Select exactly one supported live/sandbox payment provider for the environment and configure its callback secret.
3. Configure SMS provider and verify delivery to authorized test numbers.
4. Apply migrations using `npx prisma migrate deploy`; never use `migrate reset` on production.
5. Confirm `GET /api/ready` returns 200 without exposing secrets.
6. Run customer, partner and admin smoke journeys.
7. Verify webhook replay, refund, failed payment, OTP expiry and provider outage.
8. Confirm no public host ports for PostgreSQL/Redis and review firewall/Nginx/TLS.

## 6. Database and recovery

- PostgreSQL 16 / Prisma migrations are checked by CI.
- The production Compose file has a separate migration profile.
- Backup and restore scripts are present.
- CI verifies an age encryption/decryption round trip and Redis AOF persistence after restart.

Still required:
- Configure protected off-site object storage.
- Store recovery private keys separately from the production host.
- Run a real restore to a disposable database.
- Execute integrity SQL and application smoke tests after restore.
- Record backup timestamp, restore duration, RPO and RTO.

## 7. Known release blockers

| ID | Severity | Blocker | Exact action |
|---|---|---|---|
| REL-001 | Critical | Concurrent identical table booking idempotency does not replay original result. | Fix POST conflict handler and add PostgreSQL concurrency regression test. |
| REL-002 | High | Live payment/SMS providers are not verified. | Execute provider sandbox transaction and OTP delivery tests. |
| REL-003 | High | No production infrastructure or DNS/TLS evidence. | Provision staging VPS/domain/Cloudflare and verify readiness. |
| REL-004 | High | No actual off-host backup restore drill. | Configure object storage and restore encrypted backup on separate host. |
| REL-005 | High | Commission default differs between mock and PostgreSQL (8% vs 10%). | Approve policy and reconcile per-venue rates before production cutover. |
| REL-006 | High | Waitlist duplicate join and offer re-promotion gaps. | Add unique active-entry policy, leave endpoint and expiry promotion flow. |
| REL-007 | High | Restaurant opening-hour overnight and turnover buffer policies incomplete. | Agree business rules and implement additive schema/API changes. |
| REL-008 | High | No authorized restaurant pilot evidence. | Run a supervised pilot and capture operator/customer feedback. |
| REL-009 | Medium | Accessibility and physical-device testing incomplete. | Run manual keyboard/screen-reader and mobile browser checks. |
| REL-010 | Medium | Azerbaijan legal review incomplete. | Obtain qualified legal review of privacy, terms, payments, cancellation and refunds. |

## 8. Branch remediation status

Draft PR #13 contains and CI-validates the following improvements against disposable PostgreSQL/Redis:
- REL-001: fixed using transaction-scoped advisory locking and a concurrent same-key reservation replay test.
- Waitlist duplicate joins: partial unique index, race-safe replay and migration preflight that preserves existing records.
- Waitlist leave: customer-owned cancellation, including atomic release of an unaccepted offered hold.
- Table availability: per-slot COUNT loop replaced with a single date-bounded table/reservation query and in-memory interval calculation.

These are not yet on `main` and have not been deployed. The expired-offer re-promotion gap remains open.

## 9. Launch decision

Do not describe IS-TAG as production-ready or commercially validated. The defensible description is: **a CI-validated pre-production platform with a PostgreSQL reservation foundation and customer/partner/admin workflows, pending reliability fixes and external operational verification.**

A controlled staging demonstration can proceed after the P0 idempotency defect is fixed and the environment is isolated. Public launch requires all critical/high blockers to be resolved or explicitly accepted by the responsible business and security owners.

## Current branch status addendum — 2026-12-21

The original readiness findings above describe the earlier audited baseline. On the current Draft PR branch `audit/product-transformation-2026-12`, the following implementation gaps have been addressed in code:

- Concurrent table-reservation idempotency and payload-aware replay.
- Active waitlist uniqueness, customer cancellation, expiry promotion and row-level concurrency control.
- Batched table availability reads.
- Transactional SMS outbox, verified-phone/explicit-consent gate, customer settings, consent audit history, retrying worker, lease fencing and admin DEAD-letter operations.

**Verification status:** these branch changes are not considered verified until the latest Database integration, Production configuration, Restaurant Platform Validation and Playwright E2E workflows all pass. CI evidence from an earlier commit does not verify later changes.

**Release decision remains NOT PRODUCTION READY.** Still outstanding: live SMS and payment provider sandbox tests, staging deployment and smoke tests, off-host backup restoration, operational monitoring/alerting, mobile/accessibility QA, legal review of consent and messaging requirements, restaurant-operator decisions on opening-hours/turnover/no-show policies, and an authorized restaurant pilot.


## Latest branch verification addendum — 2026-12-21

The application-code commit `2d2c1a76fc29a6d49244bfbd50d4af4ce427d138` passed all four GitHub Actions workflows. Three subsequent documentation-only commits bring the current branch head to `51ab6afe431e617d70cc9def22c4464bd2d04078`; re-run CI on the final head before merge:
- Database integration checks — run `50814973625`.
- Production configuration validation — run `50814973531`.
- Restaurant Platform Validation — run `50814973535`.
- Playwright E2E — run `50814973859`.

The branch includes the reservation idempotency, waitlist expiry/promotion, QR check-in, cancellation, notification outbox/consent and mobile smoke-test changes described in PR #13. The CI result supersedes earlier statements in this report that current-head verification was still pending.

**Release decision remains NOT PRODUCTION READY.** CI does not verify live Stripe/Epoint/Twilio accounts, public staging/DNS/TLS, off-host backup restore, physical-device/WCAG accessibility, legal approval or an authorized restaurant pilot. Those gates remain open. PR #13 is still Draft and unmerged.
