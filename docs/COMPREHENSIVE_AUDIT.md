# IS-TAG Comprehensive Product and Engineering Audit

**Audit date:** 2026-12-21  
**Audited ref:** `main`  
**Audited commit:** `8d94f54530a145018ff575b127f82964ba0129c4`  
**Method:** repository tree inventory, review of project and release reports, direct inspection of representative API handlers, Prisma schema/repositories, payment/authentication/Redis boundaries, deployment assets, tests and GitHub Actions runs. This is a source-and-CI audit, not a live production penetration test or an on-site restaurant pilot.

## 1. Executive assessment

IS-TAG is materially beyond a static student prototype. The current main branch contains a Next.js 16 / React 19 / TypeScript application, separate event/hall and restaurant-table reservation models, PostgreSQL/Prisma migrations, Redis-backed OTP/session/coordination paths, payment adapters, customer/partner/admin workflows, a persistent waitlist, partner analytics, QR check-in, loyalty foundations, deployment runbooks and CI-backed browser/database tests.

The strongest verified engineering evidence is the successful set of four release workflows on the audited main commit: Database integration checks, Production configuration validation, Restaurant Platform Validation and Playwright E2E. The E2E job reports successful customer, partner and admin browser tests; the database job reports successful PostgreSQL, tests and production build. This does not establish live payment/SMS delivery, a production deployment, off-site backup restoration, accessibility conformance or real restaurant adoption.

**Release recommendation: NOT PRODUCTION READY.** Continue toward a controlled staging/pilot release only after fixing the idempotency replay defect below, closing the product-operational gaps, and completing the external release gates.

## 2. Architecture inventory

- Frontend/API: Next.js App Router and Route Handlers in `apps/web`; customer discovery, event reservation, table booking, partner and admin experiences.
- Data: PostgreSQL 16 / Prisma schema and additive migrations in `prisma/`; a legacy mock/Firebase compatibility boundary remains. Production is designed to fail closed unless `DATABASE_URL` and `PRISMA_PERSISTENCE=true` are configured.
- Coordination/auth: Redis for OTP challenge state, resend throttles and short-lived reservation coordination; PostgreSQL session records are part of the persistence model.
- Payments: Stripe and Epoint adapters; webhook signature validation and payment/refund persistence paths exist. Epoint refunds remain manual in the documented implementation.
- Differentiation foundations: table capacity-aware allocation, waitlist offers, partner analytics, verified venue profiles/reviews, QR check-in, favorites, loyalty and a grounded restaurant assistant.
- Operations: production Compose, private data network, Nginx TLS proxy, separate migration image, backup/restore scripts, readiness endpoint, maintenance and uptime workflows.

## 3. Verified findings

### P0 — Must fix before production

| ID | Severity | Location | Root cause and consequence | Required remediation | Verification |
|---|---|---|---|---|---|
| IS-P0-001 | Critical | `apps/web/src/app/api/v1/table-reservations/route.ts`, POST idempotency lookup and create catch | Two simultaneous requests with the same new `Idempotency-Key` can both pass the initial lookup. The unique index allows only one insert; the losing request catches Prisma `P2002` and returns `NO_TABLE_AVAILABLE` without re-reading the winning row. A legitimate retry therefore does not receive the original reservation response, violating the stated idempotency contract. The catch also groups several constraint errors under the same availability response. | On unique-key conflict, re-read by idempotency key; compare user, venue, date, start/end, party size and requested table. Return the original reservation for an identical payload; return 409 `IDEMPOTENCY_CONFLICT` for a different payload. Map table overlap/capacity conflicts separately. | Add a PostgreSQL-backed HTTP/service concurrency test with two simultaneous identical requests and a second test with the same key/different payload. Assert exactly one row and stable replay response. |
| IS-P0-002 | High | Production release gates; `docs/P0_RELEASE_HARDENING_AUDIT.md`, `docs/EXTERNAL_PRODUCTION_SETUP.md` | No production infrastructure or live provider transaction has been provisioned/verified in the audit record. CI is not proof of real provider behaviour or a deployed service. | Provision an isolated staging environment, configure test-mode Stripe/Epoint and SMS, execute callback/replay/refund/failure tests, and record readiness evidence. Do not enable public launch until complete. | Signed provider sandbox evidence, `/api/ready` result, and end-to-end staging smoke test. |

### P1 — High priority product/reliability work

| ID | Severity | Location | Root cause and consequence | Required remediation | Verification |
|---|---|---|---|---|---|
| IS-P1-001 | High | `apps/web/src/app/api/v1/venues/[venueId]/table-availability/route.ts` | Availability loops over every 30-minute slot and executes a separate `restaurantTable.count` query for each slot. Query count grows linearly with opening hours and causes avoidable database round trips on a discovery-critical endpoint. | Fetch active tables and overlapping reservations once for the requested day; calculate slot availability in memory, or use a measured SQL query. Preserve identical interval semantics. | Query-count test or instrumentation plus before/after latency measurement on representative table counts. |
| IS-P1-002 | High | `apps/web/src/app/api/v1/table-reservations/route.ts`; `prisma/schema.prisma` | Allocation chooses one eligible table ordered by smallest capacity. This is a deterministic best-fit baseline, not a complete smart seating optimizer: table combinations, adjacency/area constraints, service buffers and auditable staff overrides are not implemented in the inspected model/API. | Keep deterministic allocation; introduce explicit restaurant-configured constraints only after validating operational needs. Add table combinations only with a sound reservation/locking model. | Unit tests for allocation scoring and PostgreSQL race tests; partner override audit tests. |
| IS-P1-003 | High | `apps/web/src/app/api/v1/waitlist/route.ts`; `WaitlistEntry` in `prisma/schema.prisma` | Join checks for an existing active entry and then inserts; schema has no unique active-request constraint. Concurrent duplicate joins can create multiple active entries for the same user/request. No leave/cancel endpoint is present in the route tree. | Add race-safe deduplication (for example, a partial unique index over normalized active request identity) and a customer-owned cancellation endpoint. Use a migration and handle existing duplicates safely. | Parallel join test, duplicate cleanup migration test, ownership and cancellation E2E. |
| IS-P1-004 | High | `apps/web/src/app/api/v1/partner/table-reservations/[reservationId]/cancel/route.ts`; customer cancel route; maintenance route | Waitlist offer selection is performed as a follow-up to cancellation. The next eligible waiter is not visibly re-offered automatically when an offer expires; maintenance expires offers but does not itself promote the next candidate. | Centralize offer allocation in a transaction-safe service invoked after release/expiry, with one active offer per released table interval and bounded retries. | Two-waiter cancellation/expiry E2E and concurrent offer-claim test. |
| IS-P1-005 | High | `apps/web/src/app/api/v1/waitlist/route.ts`; `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md` | Waitlist status includes `CANCELLED`, but inspected route surface exposes join/list and accept only. Customers cannot explicitly leave through a documented API route. | Add authenticated DELETE/POST-cancel route with ownership predicate and state transition guard. | Customer can leave; other users cannot cancel the entry; repeated cancellation is idempotent. |
| IS-P1-006 | High | `apps/web/src/app/api/v1/venues/[venueId]/table-availability/route.ts`; `prisma/schema.prisma` | Opening-hour model stores one open and close time per weekday/date. Availability rejects intervals outside the same-day close time; overnight intervals are unsupported. No venue-level configurable cleaning/turnover buffer is represented in the inspected model. | Define explicit overnight semantics and a venue/table buffer policy before adding fields; migration must preserve current same-day behaviour. | Tests for midnight crossing, daylight/timezone boundaries, buffers and closure overrides. |
| IS-P1-007 | High | `apps/web/src/app/api/v1/internal/maintenance/route.ts` | Automatic no-show transition selects confirmed reservations only after `endsAt <= now`; the customer is therefore not marked no-show until the full reservation interval has elapsed. A restaurant may need a start-time grace period instead. | Agree an explicit no-show grace policy with restaurant operators; calculate from `startsAt + grace`, and retain manual correction/audit ability. | Boundary tests immediately before/after grace and concurrent check-in/no-show race. |
| IS-P1-008 | High | `apps/web/src/app/api/v1/partner/analytics/route.ts`; `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md` | Existing analytics aggregate event bookings, table reservations, successful gross payments, ratings and reviews. Peak time, cancellation/no-show rates, table utilization, conversion, repeat-customer and waitlist conversion are not established as complete metrics. | Add only metrics supported by persisted source events and documented definitions. Do not label gross payments as net revenue. | Metric definitions, fixtures with known expected totals, date-range boundary tests. |
| IS-P1-009 | High | `apps/web/src/lib/prismaRepository.ts`; `docs/postgres-cutover.md` | Legacy mock commission default (8%) differs from PostgreSQL default (10%). Enabling persistence can change business economics for existing venues if rates are not explicitly reconciled. | Confirm platform policy, migrate/seed per-venue commission explicitly and show the rate in partner financial reporting. | Migration review and exact commission/refund calculation tests. |
| IS-P1-010 | High | `apps/web/src/app/api/v1/notifications/route.ts`; `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md` | Persistent in-app notification records exist, but live email/SMS/push delivery, retry/dead-letter processing and delivery preferences are not demonstrated as operational. | Add an outbox and provider workers only when providers are configured; reservation commits must not depend on delivery success. | Simulated provider outage, retry deduplication and delivery-state integration tests. |
| IS-P1-011 | High | `apps/web/src/lib/prismaRepository.ts`; `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md` | Restaurant table bookings are immediately confirmed and do not currently take deposits. Event/hall bookings have a distinct payment path. | Treat table deposits as an optional per-venue policy; do not enable globally. Implement a hold/payment/expiry state machine only if pilot restaurants require it. | Provider sandbox success/failure/timeout/replay and hold expiry tests. |
| IS-P1-012 | High | `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md` | Venue verification, profile metadata and verified-visit reviews exist, but profile completeness, photo moderation and verification-decision audit logging remain incomplete. | Add a verifiable review workflow and explicit admin audit trail before displaying trust badges as comprehensive verification. | Admin decision audit and public-profile disclosure tests. |
| IS-P1-013 | High | `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md`; partner analytics | Demand forecasting and a customer-facing explainable recommendation engine are not established as implemented. A grounded assistant is not equivalent to either. | Build explainable statistical baselines only after enough reliable history exists; display unavailable/low-confidence states where data is sparse. | Backtesting on historical data and recommendation explanation/availability tests. |

### P2 — Medium priority / launch quality

| ID | Severity | Location | Root cause and consequence | Required remediation | Verification |
|---|---|---|---|---|---|
| IS-P2-001 | Medium | `apps/web/src/app/api/v1/table-reservations/route.ts`; partner reservation route | Customer list is capped at 50 and partner list at 100 without cursor pagination. Large restaurants may not be able to review full history or a busy day's bookings. | Add stable cursor pagination and date/status indexes after query-plan review. | Pagination stability under concurrent inserts and large fixture. |
| IS-P2-002 | Medium | `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md` | QR token is shown to the customer but QR image rendering and partner camera/scanner UI remain incomplete. | Add accessible QR rendering and staff scanning UI; keep server-side single-use token validation authoritative. | Camera permission denial, invalid/replayed token and manual fallback E2E. |
| IS-P2-003 | Medium | `docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md`; `docs/EXTERNAL_PRODUCTION_SETUP.md` | Broader real-device/mobile, accessibility, and external provider outage testing remains open. | Run keyboard/screen-reader checks, automated accessibility scans and representative physical-device tests. | WCAG-oriented audit with documented exceptions and device/browser matrix. |
| IS-P2-004 | Medium | `docs/EXTERNAL_PRODUCTION_SETUP.md`; `docs/PRODUCTION_DEPLOYMENT.md` | CI verifies backup encryption round-trip and Redis AOF recovery, but no real production database restore drill or confirmed off-site object-storage copy is evidenced. | Perform a staging restore from an encrypted off-host backup and record RPO/RTO. | Successful restore to disposable PostgreSQL plus integrity and application smoke checks. |
| IS-P2-005 | Medium | `prisma/schema.prisma`; business documentation | Subscription billing, transparent recurring plan entitlements and platform commission policy are not a complete commercial billing product. | Keep initial pilot billing manual/configurable; do not build a complex billing system before pricing and partner demand are validated. | Approved pricing/commission policy and partner invoice reconciliation. |
| IS-P2-006 | Medium | Legal/privacy documentation | Azerbaijan-specific privacy, consumer, e-commerce and payment obligations have not been independently validated by qualified counsel. | Obtain Azerbaijani legal review for privacy notice, terms, cancellation/refund disclosures, data retention and payment responsibilities. | Written legal review before public commercial launch. |

## 4. What is already strong

- Separate `Booking` (event/hall) and `TableReservation` (restaurant table) models and distinct APIs.
- PostgreSQL integrity functions/constraints and concurrency regression tests are present.
- Table reservation capacity and interval-overlap protections exist at database level.
- Customer/partner/admin Playwright projects and role/tenant checks exist.
- Payment webhook signature validation, payment/refund idempotency and Stripe refund reconciliation paths exist.
- Production persistence fails closed when required configuration is missing.
- Production Compose keeps PostgreSQL and Redis on an internal data network without published ports.
- Backup, restore, Nginx, readiness and operational runbooks exist.

## 5. Product differentiation assessment

| Capability | Current assessment | Customer/restaurant value | Priority |
|---|---|---|---|
| Best-fit single-table allocation | Partially implemented | Uses the smallest suitable table and reduces obvious capacity waste | P0 correctness, then P1 optimizer |
| Intelligent waitlist | Partially implemented | Converts cancellations into held offers | P1 duplicate safety, re-offer and leave flow |
| Partner analytics | Partially implemented | Basic booking/payment/review visibility | P1 metric integrity and operational metrics |
| Verified profiles/reviews | Partially implemented | Improves trust through admin verification and completed-visit reviews | P1 completeness and audit trail |
| Demand forecasting | Not implemented | Potential staffing/capacity planning | Defer until data volume is sufficient |
| Explainable recommendations | Not implemented as a distinct engine | Better discovery tied to preferences and live availability | Defer until preference and availability data are reliable |
| Loyalty | Foundation implemented | Repeat visits | P2 redemption and reversals |
| AI assistant | Implemented behind external configuration | Grounded Q&A, not an autonomous reservation engine | Keep bounded and transparent |

The defensible near-term advantage is not a generic AI assistant. It is the combination of reliable table-level availability, explainable best-fit allocation, waitlist conversion and useful partner operations. Validate these workflows with real restaurants before adding predictive AI.

## 6. CI evidence and limitations

On commit `8d94f54530a145018ff575b127f82964ba0129c4`, GitHub Actions reported success for:
- Database integration checks — run `50483737433`.
- Production configuration validation — run `50483737450`.
- Restaurant Platform Validation — run `50483737437`.
- Playwright E2E — run `50483737409`.

The E2E job reports successful customer, partner and admin browser tests. The database job reports successful PostgreSQL integration, tests and production build. These checks use disposable CI infrastructure and sandbox provider modes; they do not establish live-provider or production readiness.

## 7. Recommended execution order

1. Fix `IS-P0-001` with database-backed same-key concurrency tests.
2. Fix waitlist duplicate creation, customer leave flow and offer re-promotion after expiry.
3. Optimize table availability query count and introduce measured query/performance baselines.
4. Agree and implement opening-hours, turnover-buffer and no-show policies with pilot restaurants.
5. Complete notification outbox/provider delivery and optional table deposit lifecycle only when required.
6. Complete profile verification auditability and analytics definitions.
7. Execute staging provider tests, backup restore drill, mobile/accessibility QA and legal review.
8. Run a controlled pilot with at least one authorized restaurant; record actual operational feedback.

## 8. Branch remediation since the audited main commit

The following changes were implemented on `audit/product-transformation-2026-12` and validated by GitHub Actions on code commit `8a51de6f4d1b8ccbf212c73093f53ae93d0c04b4` (the subsequent progress-document commit did not change application code):

- **IS-P0-001:** Same-key table reservation requests are serialized with a PostgreSQL transaction-scoped advisory lock; identical requests replay the winning reservation, while payload mismatch returns 409. Concurrent Playwright regression passed.
- **IS-P1-003 (partial):** A partial unique index prevents duplicate active waitlist requests; the migration fails safely if pre-existing duplicates need operator resolution. The POST handler re-reads the winning row after a uniqueness race. A customer-owned cancellation endpoint was added; cancelling an OFFERED entry releases its HELD table reservation in the same transaction. Concurrent join/leave E2E passed.
- **IS-P1-001:** Table availability now fetches eligible tables and date-overlapping reservations in one bounded relation query, then calculates each 30-minute slot in memory. Unit interval tests and a PostgreSQL-backed before/after reservation E2E passed.

The remaining waitlist promotion-after-expiry gap, overnight hours, buffers, full seating optimization, live providers, production infrastructure and real-world validation remain open.

## 9. Audit limitations

This report uses the audited commit and repository evidence available on 2026-12-21. It does not claim a live penetration test, full source-code proof of every route, independent legal opinion, provider sandbox transaction, live database migration on production, production restore drill, load test against a deployed system, or customer/restaurant market validation. Findings are classified as confirmed source/documentation gaps where directly evidenced; policy choices are explicitly identified as decisions requiring product-owner input.

## Status addendum — 2026-12-21

The findings above are the historical baseline from the initial repository audit. They are not a statement that the current Draft PR head still has every listed defect. The following remediations have since been implemented on `audit/product-transformation-2026-12`:

- **IS-P0-001 / idempotency:** same-key concurrent table reservation requests now serialize through a PostgreSQL transaction-scoped advisory lock, compare the canonical request payload and replay the winning reservation. A different payload under the same key returns an idempotency conflict.
- **IS-P1-003 / waitlist deduplication and leave:** a partial unique index protects active request identity; duplicate races re-read the winning entry; owner-scoped cancellation releases an unaccepted hold atomically.
- **IS-P1-004 / expiry promotion:** maintenance reclaims expired offers and promotes the next compatible waiter with row locks, bounded holds and retry markers for transient table conflicts.
- **Availability:** slot calculations use bounded date-scoped reads rather than a database count query for every slot.
- **IS-P1-010 / notification delivery:** critical notifications enqueue SMS transactionally for verified, opted-in users. A bounded worker, retries, lease fencing, DEAD-letter operations, admin replay audit and customer consent history are implemented.
- **Consent enforcement:** worker claims re-check verification and current consent; pending or expired-lease jobs are cancelled if eligibility is lost.

The current branch is still a Draft PR. Fresh CI for the latest branch head is the verification gate; implementation presence must not be reported as a passing test result until all four workflows pass. Live provider delivery, staging, backup restoration, accessibility and real restaurant pilot evidence remain external release gates.
