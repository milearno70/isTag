# IS-TAG Security Review

**Review date:** 2026-12-21  
**Baseline reviewed ref:** `main` at `8d94f54530a145018ff575b127f82964ba0129c4`  
**Branch revalidation:** `audit/product-transformation-2026-12` at `ba60f6aa60bf6391696746dcfa5b7f45f158bb77`  
**Review type:** source-level security review plus CI evidence review. Not a penetration test or legal compliance certification.

## Executive conclusion

The repository has meaningful security controls: role-aware API handlers, tenant ownership predicates on inspected partner routes, OTP attempt/expiry controls, hashed session/QR tokens, payment webhook signature checks, PostgreSQL constraints, a static route-authorization CI check, production fail-closed persistence, private database networking and protected backup scripts.

The platform is **not security-cleared for production**. The static authorization scanner is a regression tripwire, not proof of every resource-level predicate. Live provider configuration and staging attack testing remain open. The reservation idempotency race described below is also a reliability/integrity issue with security relevance because duplicate requests are not handled according to the API contract.

## Controls observed

| Area | Evidence | Assessment |
|---|---|---|
| Production persistence | `apps/web/src/lib/prisma.ts` requires `DATABASE_URL` and `PRISMA_PERSISTENCE=true` in production and throws rather than falling back to mock storage. | Good fail-closed control. Verify deployed environment. |
| Authentication | `firebaseServerAuth.ts`, `authSession.ts`, Redis OTP state; database roles are mapped from persisted user records when persistence is enabled. | Source controls exist. Review token revocation, provider outage and role synchronization in staging. |
| Authorization | `partnerAuth.ts`, per-venue owner/staff predicates, `docs/API_AUTHORIZATION_MATRIX.md`, `scripts/check-api-authorization.mjs`. | CI static scan plus selected E2E. Must keep resource-specific tests for every new route. |
| OTP abuse | Redis resend claims, bounded attempts and one-time challenge operations have unit coverage per project reports. | Good baseline; live SMS fraud controls and provider outage tests remain. |
| Payment callbacks | Stripe timestamp/HMAC signature validation; Epoint signed payload validation; generic HMAC path; provider event/idempotency records. | Good baseline; verify sandbox transactions, replay and amount/currency mismatch end to end. |
| Session and QR secrets | PostgreSQL session token hashes and one-time QR token hashes are documented/implemented. | Good; ensure logs never contain raw values. |
| Database integrity | Foreign keys, checks, unique keys, exclusion/trigger/function protections and PostgreSQL concurrency suites. | Strong database boundary; continue testing new state transitions. |
| Production network | `docker-compose.production.yml` keeps PostgreSQL/Redis on an internal network without published host ports. | Good Compose topology; host firewall and actual deployed network remain unverified. |
| Backup | Encrypted backup scripts and restore runbook; CI encrypted round-trip. | Real off-host backup and restore drill remain unverified. |

## Findings and required actions

### SEC-001 — Idempotency race does not replay original reservation
- **Severity:** High.
- **Location:** `apps/web/src/app/api/v1/table-reservations/route.ts`, POST idempotency lookup and Prisma create catch.
- **Evidence:** A request first queries `tableReservation.findUnique({ where: { idempotencyKey } })`; on no row, it later inserts. The catch maps Prisma `P2002` to `NO_TABLE_AVAILABLE` and does not re-query the idempotency key. Two concurrent identical requests can therefore yield one success and one false availability conflict.
- **Impact:** Client retries can be misreported as unavailable and may encourage duplicate attempts under a different key.
- **Fix:** On unique-key race, re-read by idempotency key and compare the canonical payload. Return the existing reservation for a true replay; return 409 for payload mismatch. Do not collapse unrelated unique/constraint errors.
- **Test:** Parallel identical POST requests and same-key/different-payload POST requests against PostgreSQL.

### SEC-002 — Waitlist active-entry deduplication is not race-safe
- **Severity:** Medium/High.
- **Location:** `apps/web/src/app/api/v1/waitlist/route.ts`; `WaitlistEntry` model in `prisma/schema.prisma`.
- **Evidence:** Existing-entry lookup is followed by insert. The model has indexes but no unique constraint for an equivalent active request.
- **Impact:** Simultaneous requests can create duplicate active waitlist entries.
- **Fix:** Add a migration with a safe active-entry uniqueness strategy; clean existing duplicates deterministically before enforcing it.
- **Test:** Concurrent join requests return one logical active entry.

### SEC-003 — Authorization scanner is not a substitute for tenant-level review
- **Severity:** Medium.
- **Location:** `scripts/check-api-authorization.mjs`, `docs/API_AUTHORIZATION_MATRIX.md`.
- **Evidence:** The matrix itself states that source guard matching does not prove the correct ownership predicate. Runtime E2E covers selected customer ownership, partner cross-tenant denial, QR check-in and admin operations.
- **Impact:** New routes or mutations can contain a recognized role guard but still access another tenant's record if the query is not scoped correctly.
- **Fix:** Require a negative cross-tenant test for every tenant-scoped route and review ownership in the database query/update predicate.
- **Test:** Customer A cannot access customer B's reservations; partner A cannot read/update partner B's venue, table, booking, menu, analytics or staff records.

### SEC-004 — Live provider callback and refund lifecycle not externally verified
- **Severity:** High.
- **Location:** `apps/web/src/app/api/v1/payments/webhook/route.ts`, `apps/web/src/lib/paymentGateway.ts`, `docs/EXTERNAL_PRODUCTION_SETUP.md`.
- **Evidence:** Signature validation code and automated tests exist, but no live provider transaction is evidenced. Epoint refund processing remains manual; Stripe refund flow requires staging sandbox reconciliation.
- **Impact:** A source-correct adapter can still fail due to provider configuration, event semantics, merchant settings or callback delivery.
- **Fix:** Run provider sandbox success, decline, duplicate callback, stale/invalid signature, amount/currency mismatch, timeout and full/partial refund tests.
- **Test:** Persisted provider transaction IDs, idempotent event replay and reconciliation state verified in PostgreSQL.

### SEC-005 — Notification persistence is not delivery assurance
- **Severity:** Medium.
- **Location:** `apps/web/src/app/api/v1/notifications/route.ts`, cancellation/booking handlers, `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md`.
- **Evidence:** In-app notification records are persisted. Live email/SMS/push delivery, retries and dead-letter processing are not evidenced as configured.
- **Impact:** Customers may not receive timely confirmation/waitlist messages despite the in-app record existing.
- **Fix:** Use a transactional outbox and idempotent provider workers. Do not roll back a committed reservation when delivery fails.
- **Test:** Provider outage, retry, duplicate delivery and delivery-status tests.

### SEC-006 — Operational restore and alerting are not proven in production
- **Severity:** Medium/High.
- **Location:** `scripts/backup-postgres.sh`, `scripts/restore-postgres.sh`, `docs/EXTERNAL_PRODUCTION_SETUP.md`.
- **Evidence:** CI checks encryption round-trip and Redis AOF restart recovery; documentation requires real off-site copies and restore on a separate host. No production restore drill is evidenced.
- **Impact:** Backups may exist but still be unusable or incomplete in a disaster.
- **Fix:** Run scheduled encrypted off-site backup and restore into disposable PostgreSQL; measure RPO/RTO and retain evidence.
- **Test:** Restore database, run SQL integrity checks and customer/partner/admin smoke flows.

## Security test checklist before pilot

- [ ] Cross-tenant IDOR tests for all customer and partner resources.
- [ ] CSRF/cookie-origin review for session-authenticated mutations.
- [ ] XSS review of restaurant content, customer notes, review text and AI assistant output.
- [ ] Rate-limit tests for OTP, login/session and expensive discovery/assistant endpoints.
- [ ] Provider callback replay, timestamp, signature, amount and currency mismatch tests.
- [ ] Secret and PII scan of source, logs, CI artifacts and error reporting.
- [ ] Dependency audit with remediation of reachable high/critical advisories.
- [ ] Production CORS, cookie flags, TLS, trusted origin and security-header verification.
- [ ] Backup restore drill and restricted access verification.
- [ ] Incident response and credential rotation procedure.

## Branch remediation status

On branch `audit/product-transformation-2026-12`:
- SEC-001 is remediated with transaction-scoped PostgreSQL advisory locking, payload comparison and same-key concurrent replay. The concurrent Playwright test passed.
- SEC-002 is remediated with a partial unique index for active waitlist request identity, P2002 replay resolution, and an owner-scoped cancellation endpoint. Concurrent join/leave E2E passed.
- The availability endpoint was changed to one date-bounded reservation read plus in-memory interval checks; its PostgreSQL E2E passed.

These changes are in draft PR #13 and are not yet merged to main or deployed.

## Residual risk statement

No known source evidence in this review proves an exploitable SQL injection, SSRF, plaintext password storage or public PostgreSQL/Redis port in the production Compose file. This must not be interpreted as proof that such vulnerabilities are absent. A dedicated penetration test and staging configuration review remain necessary. Do not claim OWASP compliance or legal compliance from this document.

## Status addendum — 2026-12-21

This addendum updates the historical findings above for the current Draft PR branch `audit/product-transformation-2026-12`:

| Finding | Current branch status | Evidence / remaining limit |
|---|---|---|
| SEC-001 — table reservation idempotency race | Remediated in code | PostgreSQL advisory-lock serialization, payload-aware replay and concurrency regression coverage. Latest CI must pass before verification is closed. |
| SEC-002 — duplicate active waitlist entries | Remediated in code | Partial unique index, race-safe replay, owner-scoped cancellation and expiry promotion. Latest CI must pass before verification is closed. |
| SEC-005 — notification persistence vs delivery | Partially remediated | Transactional SMS outbox, consent gate, bounded worker, retry/DEAD handling, lease fencing, admin audit and PostgreSQL tests are implemented. Provider sandbox and real-world delivery remain unverified. |

Additional notification controls now include append-only application-level consent and replay event records. The worker revalidates verified-phone state and consent at claim time. An already active provider request cannot be reliably recalled after opt-out. SMS delivery remains at-least-once; Twilio's basic Messages API does not provide an end-to-end idempotency guarantee in this implementation.

The static authorization scanner remains a regression tripwire, not proof of complete resource-level authorization. The platform is **not security-cleared for production** until latest CI passes, live provider/staging testing and independent security review are completed.


## Current-head CI evidence — 2026-12-21

The current Draft PR head `ba60f6aa60bf6391696746dcfa5b7f45f158bb77` had Database integration checks, Restaurant Platform Validation and Playwright E2E completed successfully (runs 50815902820, 50815902843 and 50815902948). Production configuration validation (run 50815902993) was still in progress at the time of this update. Security review status therefore remains conditional on that final workflow and on the external checklist above. The branch changes are not merged or deployed.


## Phase 2 finding — payment callback amount and identity validation

**Status: remediation implemented, verification pending.** The previous `istag_confirm_payment` function accepted a validly signed callback amount and used it to calculate commission/net payout without comparing it to the booking's persisted `deposit_amount`. Its duplicate-event lookup also returned an existing payment without asserting that booking, provider, transaction ID, idempotency key and amount all matched. The new migration `20261221130000_payment_callback_amount_integrity` adds those checks and rejects callbacks for non-HELD or expired bookings. CI PostgreSQL migration and negative-case regression tests are required before marking this finding verified. No production database migration has been run.

## Phase 2 current-head remediation — 2026-12-21

The following source-level controls are implemented on the Draft PR branch. Database integration, platform validation, production-configuration validation and Playwright E2E all passed on code commit `047ffaff0ea97ca94b2737a99f39b33fcc42dd55`.

| Area | Implemented control | Verification evidence |
|---|---|---|
| Payment callback integrity | Booking row lock precedes replay lookup; replay identity binds booking/provider/transaction/idempotency key/amount. UTC expiry handling avoids timezone-naive hold errors. | PostgreSQL SQL integrity and parallel same-callback regression tests. |
| Captured amount mismatch | A signed captured amount that does not match the booking payable amount is persisted with a refund request; it does not confirm the booking or discard the charge. Expired/cancelled/completed charges are also reconciled to refunds. | PostgreSQL negative and late-payment cases. |
| Refund integrity | Payment-scoped advisory lock serializes refund reservations; aggregate refunds cannot exceed captured amount. Refund status is recalculated on both PROCESSED and REJECTED transitions. | PostgreSQL refund integrity and concurrent-refund regression tests. |
| Cancellation race | Cancellation acquires the booking lock before reading captured payments and creating refund requests. Partially refunded payments are included. | Source-level transaction ordering; final integration suite. |
| Provider identity | Stripe webhook and return paths use the same PaymentIntent identity. Epoint webhook and return paths use the same Epoint transaction identity. | Unit tests for Stripe identity and Epoint transaction-based Get Status. |
| Epoint return verification | A PostgreSQL payment-attempt record persists the Epoint transaction ID and binds the redirect to a booking-owned attempt UUID. Get Status queries by the Epoint transaction field. Epoint callbacks may omit currency; checkout is fixed to AZN and explicit non-AZN responses are rejected. | Payment gateway unit tests and PostgreSQL migration/integration suite. |
| OTP abuse resistance | Redis-backed per-IP and per-phone limits apply to OTP send and verify in addition to per-challenge controls. | Source implementation; final platform validation. |

**Important boundary:** These are repository-level remediations. No live Epoint/Stripe merchant transaction, provider refund, production migration, off-site restore drill or production deployment is evidenced here. SEC-004 external-provider and staging validation remains a pre-pilot operational requirement. The static authorization scanner remains a regression tripwire, not proof of complete resource-level authorization.


## Phase 3 security addendum — venue timezone handling (2026-12-21)

The overnight-hours change adds a non-secret IANA timezone identifier to each venue. Partner weekly-hours updates validate the identifier using the runtime timezone database and remain scoped to a venue owned by or staffed by the authenticated partner. Reservation availability, reservation creation and waitlist creation use the same server-side venue timezone and opening-hours validation; the client consumes the server-provided reservation instant rather than constructing a fixed UTC+4 timestamp. DST gaps are rejected and ambiguous fall-back wall times resolve deterministically to the earlier instant. The selected date's special-hours override suppresses the previous day's overnight tail.

The migration `20261221220000_venue_time_zone` adds a non-null column with an `Asia/Baku` default and does not alter existing reservation or customer data. Unit tests cover midnight and DST boundaries. All four CI workflows passed on code commit `46f04eb50b0a574541490e159828f447f6d0a99f` (runs 50860359520, 50860360397, 50860359695, 50860359553).

This change does not constitute a full authorization audit, penetration test or security clearance. Existing role/resource-ownership findings and external staging/provider checks remain open. No production migration or deployment was performed.


## Phase 3 security addendum — staff walk-ins (2026-12-21)

Walk-in creation is server-authorized: a valid partner session is insufficient by itself; the database user must have `VENUE_ADMIN` or `VENUE_STAFF`, and the target venue must be an APPROVED restaurant owned by or assigned to that user. The request requires an idempotency key. Allocation and creation run transactionally and remain protected by the PostgreSQL exclusion constraint. The actor, action, status transition and timestamp are persisted in a dedicated audit table; PII is not copied into audit metadata.

Walk-in guests do not receive synthetic customer accounts. Guest phone is optional and the walk-in path does not enqueue SMS or email. Customer-only notifications and loyalty maintenance guard nullable `user_id`. Migration `20261221230000_walk_in_reservations` adds guest fields and an audit table and makes reservation `user_id` nullable without rewriting existing rows. CI on commit `b9f5a81317a311a4b3f8cd8ea3dfba9f2517b405` passed: Database 50862872323, Platform 50862872379, Playwright 50862872328, Production configuration 50862872313.

Remaining security work: define guest PII retention/deletion policy, finish the full resource-ownership review, formalize staff permission granularity and audit retention, and perform external security/staging verification. No production data migration was run.


## P1 security addendum — reservation modification (2026-12-21)

Customer and partner modification routes perform backend authorization. Customer identity is resolved from the authenticated session's phone to the database user and must match the reservation's `userId`. Partner identity is resolved similarly and must be a `VENUE_ADMIN` or `VENUE_STAFF` associated with the reservation venue as owner or assigned staff. Authorization and reservation state are checked again inside a transaction after acquiring a row lock.

Changes execute at serializable isolation; the existing PostgreSQL exclusion constraint remains the final protection against different reservations racing for one table. The service rejects terminal/past/seated bookings, validates venue-local time, duration, opening hours and party size, and writes an actor-attributed before/after audit record in the same transaction. Customer notification is transactional. No PII is copied into audit metadata. No schema change was required; the existing audit table is reused. CI passed all four workflows on `e10bdb72913014820d86b192eda8f7861a265e85`; six service tests and 25 Playwright tests passed.

Remaining work: full route-by-route resource ownership audit, staff permission granularity and audit retention policy remain open. No production deployment or external security review was performed.


## P1 security addendum — partner reservation status actions (2026-12-21)

The new status endpoint accepts only `SEAT` and `COMPLETE`; it rejects arbitrary status values. A partner session must resolve to a database `VENUE_ADMIN` or `VENUE_STAFF` and the actor must own or be assigned to the target venue. The service acquires a reservation row lock, rechecks current status, and commits status plus audit event in one serializable transaction. Invalid/replayed transitions do not write status changes. QR check-in now records the actor and transition in the same transaction as QR token consumption.

The review path no longer upgrades confirmed-but-not-seated reservations to completed based solely on elapsed time. This prevents reviews from being treated as verified visits without a recorded seating/completion action. Five service tests and 25 Playwright tests passed; all CI workflows passed on `5154e6536d6304318875cefc7673d63770b3d031`. No schema change was required. Remaining work includes full route-by-route ownership review, audit retention policy and external security review.


## P1 security addendum — internal reservation notes (2026-12-21)

Internal notes are stored separately from customer-visible reservation fields. Only partner sessions mapped to database `VENUE_ADMIN`/`VENUE_STAFF` accounts with owner/staff association can list or add notes. Note creation rechecks venue access after acquiring the reservation row lock and commits the note plus an actor-attributed audit event atomically. Audit metadata contains the note ID only; note content is not duplicated into logs/audit metadata. Customer reservation endpoints do not select or serialize the internal notes relation. E2E verified customer non-disclosure and cross-venue denial. Notes are append-only and capped at 2,000 characters; latest 100 are returned. The additive migration uses restrictive foreign keys so deleting an author or reservation cannot silently erase note history. Account deletion and retention policy must account for this restriction. Four service tests and 25 Playwright tests passed; Database and Platform CI passed; Production configuration validation was pending at checkpoint.


## P1 security addendum — cover image moderation (2026-12-22)

A partner-submitted cover replacement is stored in `cover_image_pending_url`, separate from the approved public `cover_url`. The partner profile route requires the partner session and venue owner/staff association; admin review requires the administrative role and records reviewer, decision, reason, image URL and transition in the append-only `VenueMediaAudit` table. Partner submission and removal events are recorded in the same database transaction as the profile change. Partner media changes acquire a venue row lock and re-read current media state before updating; admin review is row-locked. Public catalog/discovery queries do not select or serialize the pending candidate. Rejection preserves the prior approved image. Tests cover public preservation, pending/approved/rejected transitions and immutable audit records. All four CI workflows passed on `02fb9ed3839ebc94739533c093f22743938e91cd`; 26 Playwright tests passed. Remaining controls include external image-hosting/content scanning review, staging verification, and a full independent security assessment.
