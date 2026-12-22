# IS-TAG Comprehensive Product and Engineering Audit

**Original audit date:** 2026-12-21  
**Original baseline:** `main` at `8d94f54530a145018ff575b127f82964ba0129c4`  
**Revalidation note:** this file is a historical audit snapshot, not a current list of confirmed open defects. The source has changed since its original baseline. Current main CI evidence and release gates are maintained in [STAGING_HARDENING_STATUS.md](STAGING_HARDENING_STATUS.md).

## Revalidation notice (2026-12-22)

Several findings recorded below as open on the original baseline have since been implemented in the current source. Examples verified in the current follow-up branch:
- Table reservation creation serializes identical idempotency keys with a PostgreSQL advisory transaction lock, replays an identical request and rejects a different payload with `IDEMPOTENCY_CONFLICT`.
- Waitlist join uses a partial unique index for active duplicate requests, and a customer-owned cancellation route exists.
- Table availability fetches eligible tables and overlapping reservations in a bounded set of queries and calculates slots in memory.
- Automatic no-show eligibility uses the configured start-time grace interval, and the partner/customer state changes serialize through guarded updates.
- Payment callback persistence validates booking amount/currency and provider transaction identity at the PostgreSQL trust boundary.

The examples above are source-level revalidation, not a claim that every historical finding below has been re-audited. Treat the remaining tables as historical findings requiring fresh verification before acting on them. Main CI on merge commit `e41dbd3efce9619c69f4c43bb2ebdf523ce3b36d` passed across database integration, production configuration/image build, Restaurant Platform Validation and Playwright E2E; see the linked current release-status document for exact workflow runs. PR #19 additionally adds Azerbaijan alphanumeric Twilio sender ID support. Live staging, provider and pilot evidence remains external.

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


## 10. Current branch revalidation — 2026-12-21

The findings in sections 3–7 describe the initial `main` baseline. They must not be read as though every original defect remains present on the current Draft PR branch. The current branch head inspected for this update is `ba60f6aa60bf6391696746dcfa5b7f45f158bb77`.

| Finding | Current branch status | Evidence and remaining limitation |
|---|---|---|
| IS-P0-001 — same-key reservation idempotency race | **REMEDIATED; current-head E2E passed** | Transaction-scoped PostgreSQL advisory lock, canonical payload comparison, safe replay and mismatch conflict. Current-head Playwright run 50815902948 succeeded. |
| IS-P0-002 — production/provider verification | **OPEN / BLOCKED externally** | No live staging/provider transaction evidence. Requires provider credentials and isolated infrastructure. |
| IS-P1-001 — per-slot availability query amplification | **REMEDIATED; current-head DB and E2E workflows passed** | One date-bounded table/reservation read feeds in-memory half-open interval calculations. Unit and PostgreSQL-backed E2E coverage; current-head DB run 50815902820 and E2E run 50815902948 succeeded. |
| IS-P1-002 — full smart seating optimizer | **PARTIALLY IMPLEMENTED** | Deterministic best-fit single-table allocation exists. Multi-table combinations, adjacency/area constraints, configurable turnover buffers, staff override audit and allocation explanations are not established. |
| IS-P1-003 — duplicate active waitlist joins and customer leave | **REMEDIATED; current-head tests passed** | Partial unique index, safe duplicate-race replay and owner-scoped cancellation; cancellation releases an unaccepted hold transactionally. Current-head DB/E2E workflows succeeded. |
| IS-P1-004 — promotion after offer expiry | **REMEDIATED in branch; current-head E2E passed** | Maintenance locks expired offers, expires matching holds and attempts FIFO promotion; retry marker handles temporary conflicts. Current-head E2E run 50815902948 succeeded. |
| IS-P1-005 — customer waitlist leave endpoint | **REMEDIATED; current-head E2E passed** | Authenticated owner-scoped cancellation endpoint and repeated-cancel coverage. |
| IS-P1-006 — overnight hours and turnover buffers | **PARTIALLY REMEDIATED** | Overnight opening-hours/timezone behavior is implemented and CI-verified on the Draft PR branch. A configurable turnover/cleaning buffer policy remains unresolved pending restaurant operator agreement. |
| IS-P1-007 — no-show grace policy | **TECHNICAL CONTROLS VERIFIED; OPERATOR POLICY SIGN-OFF OPEN** | Maintenance and partner no-show use venue-configured grace from reservation start with a conditional CONFIRMED-only transition. PostgreSQL integration verifies 5-minute vs 30-minute venue settings and preserves SEATED status. Default 15 minutes remains provisional pending operator approval. |
| IS-P1-008 — complete restaurant operational analytics | **PARTIALLY IMPLEMENTED; source-backed metrics CI-VERIFIED** | Added reservation status counts, cancellation/no-show rates with a confirmed-or-later denominator, identified repeat completed customers, venue-local peak start hour and current waitlist status counts. Table utilization, discovery conversion and waitlist conversion remain unavailable until their denominators/event histories can be validated. Gross paid amounts are explicitly gross, not net. |
| IS-P1-009 — commission default reconciliation | **OPEN / VERIFY POLICY** | Audit baseline identified a mock-vs-PostgreSQL default mismatch. A product-approved commission policy and migration/reporting reconciliation are still required; do not infer a chosen commercial rate. |
| IS-P1-010 — reliable notification delivery | **PARTIALLY REMEDIATED; current-head DB/E2E passed** | Transactional SMS outbox, explicit consent, verified-phone checks, bounded worker, retry/dead-letter, lease fencing and admin replay/consent audit are implemented. Current-head DB run 50815902820 and E2E run 50815902948 succeeded. External provider delivery remains unverified; semantics are at-least-once. |
| IS-P1-011 — optional table deposits | **NOT IMPLEMENTED / PILOT DEPENDENT** | Table bookings are not evidenced as using an optional deposit lifecycle. Decide with pilot venues before implementing. |
| IS-P1-012 — complete verified profile auditability | **REMEDIATED; all four current-head CI workflows passed** | Append-only actor-attributed verification decisions, admin-only history, profile completeness score, pending cover-image candidate storage, admin approve/reject workflow, partner submission/removal audit, and public-disclosure regression coverage are implemented. CI passed on `02fb9ed3839ebc94739533c093f22743938e91cd` (Database `50985966234`, Platform `50985966313`, E2E `50985966268`, Production `50985966242`; 26 browser tests). External legal verification remains a release gate. |
| IS-P1-013 — demand forecasting and distinct explainable recommendation engine | **NOT IMPLEMENTED as complete capabilities** | Do not equate the grounded assistant or basic best-fit allocation with a forecast or customer preference recommendation engine. |
| IS-P2-001 — customer/partner booking history pagination | **REMEDIATED; all four CI workflows passed** | Bounded keyset pagination over reservation date, start instant and ID; date/time/status/party-size filters, tenant-scoped partner venue filters, composite indexes and customer/partner calendar grouping/load-more UI. Database `50883543072`, Platform `50883543052`, Playwright `50883543235` (25 passed), Production config `50883543246`; unit/route tests 145 passed on commit `9bd3277fa11779ea9efd13c9afc516eba6decdc0`. |
| IS-P2-002 — end-to-end QR scanner UX | **IMPLEMENTED; PHYSICAL-DEVICE CAMERA VALIDATION OPEN** | Local accessible SVG QR rendering uses a pinned MIT encoder; partner camera scan uses BarcodeDetector where supported and fills the manual confirmation field. Manual token entry remains fallback; server-side SHA-256 single-use validation remains authoritative. Customer QR render and partner scanner/check-in Playwright tests passed. |
| IS-P2-003 — mobile/accessibility | **RESPONSIVE/KEYBOARD SMOKE VERIFIED; DEVICE/SCREEN-READER QA OPEN** | Customer and partner reservation/check-in pages are covered at 320/375/430px with no horizontal overflow; customer QR reveal and partner token input have keyboard activation coverage. 28 Playwright tests passed. This is not a WCAG 2.2 AA audit or physical-device validation. |
| IS-P2-004 — off-site backup restore | **NOT VERIFIED** | Runbooks and CI backup checks exist; no real off-host restore drill or measured RPO/RTO evidence. |
| IS-P2-005 — commercial billing | **NOT IMPLEMENTED as a complete billing product** | Subscription entitlements/invoicing and approved pricing remain product/business decisions. |
| IS-P2-006 — Azerbaijan legal review | **NOT VERIFIED** | Qualified local legal review is required; this report is not legal advice or compliance certification. |

### Current-head CI snapshot

At the time this addendum was written, the four workflows for `ba60f6aa60bf6391696746dcfa5b7f45f158bb77` were:

- Database integration checks — **success**, run 50815902820.
- Restaurant Platform Validation — **success**, run 50815902843.
- Playwright E2E — **success**, run 50815902948.
- Production configuration validation — **in progress**, run 50815902993.

Therefore, current-head CI was **3/4 complete**, not fully green, at audit publication time. Do not state that all four current-head workflows passed until run 50815902993 completes successfully. The previous four-workflow success on application commit `2d2c1a76fc29a6d49244bfbd50d4af4ce427d138` remains historical evidence only.

### Phase 1 conclusion

The repository inventory, source-level audit, severity-ranked findings, security review, architecture documentation and progress record exist. The highest-priority source findings were cross-checked against the current branch and reclassified above. Remaining findings are explicit work items, policy decisions or external verification gates. **Phase 1 — audit deliverables: COMPLETED.** This does not mean all audit findings are fixed or that the platform is production-ready.


## Phase 2 — critical remediation update (2026-12-21)

A code-level payment integrity gap was identified in the PostgreSQL `istag_confirm_payment` function: the signed callback's gross amount was not compared to the persisted booking deposit, and the idempotent replay lookup did not validate all callback identity attributes. Migration `20261221130000_payment_callback_amount_integrity` now enforces:
- exact booking/provider/provider transaction/idempotency/amount match for duplicate callbacks;
- booking state must still be HELD;
- payment hold must not have expired;
- currency must be AZN and callback amount must equal the persisted deposit;
- payment insert and booking confirmation occur only after these checks.

**Status: IMPLEMENTED, NOT YET VERIFIED.** Disposable PostgreSQL migration execution and negative-case regression tests are still required. This change is in the Draft PR branch and is not deployed. Phase 2 remains IN PROGRESS.

## Phase 2 — critical payment, refund and authentication hardening (2026-12-21)

Implemented on the Draft PR branch:
- Payment callback validation now serializes on the booking row before replay lookup and binds replay to the complete immutable payment identity.
- The payment confirmation function runs in UTC for timezone-naive hold expiry values.
- Valid captured charges that do not match the booking payable amount, or arrive after a terminal booking state, are persisted and queued for refund instead of confirming an invalid booking or losing the charge.
- Deposit/full-total and outstanding-balance settlement are supported. Outstanding balance excludes all non-rejected refund reservations.
- Refund reservations are serialized by payment-scoped advisory lock; aggregate refunds cannot exceed the captured amount. Payment status is recalculated after both refund success and refund rejection.
- Cancellation reads payments only after acquiring the booking cancellation lock, and includes partially refunded payments.
- Stripe webhook/return and Epoint webhook/return share stable provider transaction identities. Epoint checkout attempts persist the provider transaction ID and the return flow uses the provider's transaction-based Get Status API.
- OTP send and verification use Redis-backed IP and phone rate limits.
- Payment return UI reports a captured-but-not-applied charge and does not extend Redis reservation locks unless PostgreSQL confirms the booking.

Phase 2 verification is based on the final GitHub Actions run set recorded in the implementation progress document. Live merchant payments/refunds, staging rollout, production migration, external restore drill, penetration testing and legal review are operational release gates, not claimed as completed by this repository change.

## Phase 3 addendum — overnight opening hours (2026-12-21)

**P1 overnight opening hours: COMPLETED on the Draft PR branch.** The venue model now stores a validated IANA timezone (existing rows default to `Asia/Baku`). Weekly and special opening-hours APIs accept overnight intervals. Availability includes after-midnight slots belonging to the previous day's overnight schedule; a selected date's special-hours override takes precedence. Reservation and waitlist creation validate the same venue-local date/time boundaries. DST nonexistent times are rejected; ambiguous fall-back times resolve to the earlier instant.

Evidence: migration `20261221220000_venue_time_zone`; helper and tests in `apps/web/src/lib/openingHours.ts` and `openingHours.test.ts`; availability, reservation, waitlist and partner opening-hours API changes. Tests cover midnight crossing, close boundary, Baku conversion, DST spring-forward/fall-back and calendar arithmetic. All four workflows passed on code commit `46f04eb50b0a574541490e159828f447f6d0a99f`: Database integration 50860359520, Restaurant Platform Validation 50860360397, Playwright E2E 50860359695, Production configuration validation 50860359553.

The migration is additive and preserves existing rows. Rollback should retain the unused `time_zone` column; dropping it after partner configuration would destroy configured data. No production migration, live provider transaction, staging deployment or restaurant pilot was performed. The platform is not production-ready while the other P1/P2 items and external release gates remain open.


## Phase 3 addendum — staff walk-in registration (2026-12-21)

**P1 staff walk-in registration: COMPLETED on the Draft PR branch.** The new partner endpoint requires a partner session, database role `VENUE_ADMIN` or `VENUE_STAFF`, venue ownership/staff association and an APPROVED restaurant. It creates a walk-in guest record without a fabricated customer account, allocates a best-fit table under the existing overlap/turnover protection, marks the guest `SEATED`, and records the actor/status/time in `table_reservation_audits`. Idempotency is required. The partner dashboard exposes the workflow. Customer-only notifications and loyalty maintenance skip guest rows with null `user_id`.

Evidence: migration `20261221230000_walk_in_reservations`; endpoint `apps/web/src/app/api/v1/partner/venues/[venueId]/walk-ins/route.ts`; dashboard `PartnerTableReservations.tsx`; PostgreSQL test in `prisma-concurrency.test.ts`; Playwright test in `partner.spec.ts`. All four workflows passed on commit `b9f5a81317a311a4b3f8cd8ea3dfba9f2517b405`: Database 50862872323, Platform 50862872379, Playwright 50862872328, Production configuration 50862872313.

Migration rollback must preserve walk-in rows, guest identity fields and audit history. Restoring non-null `user_id` requires a separate consent-aware migration; no automatic deletion or fabricated customer account is acceptable. No production deployment or restaurant pilot was performed. Other P1/P2 items and external release gates remain open.


## P1 audit addendum — reservation modification (2026-12-21)

**Customer and partner reservation modification: COMPLETED on the working branch.** Customer PATCH is limited to the authenticated database customer who owns the booking. Partner PATCH requires a partner session, database `VENUE_ADMIN` or `VENUE_STAFF` role, and venue owner/staff association. Both use a shared service with row locking and serializable transaction semantics, venue-timezone local-time validation (including overnight hours), duration and turnover policy enforcement, best-fit table reallocation, and the existing database overlap exclusion constraint. Successful edits persist actor-attributed before/after audit metadata and a customer notification atomically. UI edit forms are present in customer and partner booking lists.

No schema migration was needed. Six service tests passed; customer and partner Playwright modification journeys passed. All four CI workflows passed on commit `e10bdb72913014820d86b192eda8f7861a265e85` (Database 50877719892, Platform 50877719809, Production config 50877719907, Playwright 50877720009; 25 browser tests passed). No production migration or live pilot was performed. Application rollback must retain audit events and reservation changes; do not delete history.


## P1 audit addendum — partner seating and completion (2026-12-21)

**Status: COMPLETED.** Partner status action endpoint permits only `CONFIRMED -> SEATED` and `SEATED -> COMPLETED`. The service verifies owner/staff association, locks the reservation row, performs a serializable transition and records actor, from/to status and timestamp in the existing audit table. QR check-in writes a corresponding actor-attributed audit event atomically with token consumption. Partner UI has manual seating/completion controls. Customer bookings are auto-confirmed at creation, so confirm/reject was deliberately not introduced.

The verified-review path no longer converts past confirmed table bookings into completed visits. A table review requires a completed reservation; the E2E journey verifies rejection before completion and acceptance after partner completion. No schema migration was required. Five service tests and all 25 Playwright tests passed; all four CI workflows passed on `5154e6536d6304318875cefc7673d63770b3d031` (Database 50879557625, Platform 50879557517, Production config 50879557422, Playwright 50879557514). No production deployment or pilot was performed.


## P1 audit addendum — internal staff notes (2026-12-21)

**Status: IMPLEMENTED; final production-configuration workflow pending.** Added a dedicated append-only notes table, author and creation timestamp, 2,000-character validation, indexes, and restrictive foreign keys. Partner-only GET/POST routes require an authenticated partner database role and venue owner/staff association. Note creation locks the reservation row and stores note plus audit metadata atomically. The audit stores only the note ID, not the body. Partner UI exposes notes; customer APIs do not select or return the field. Playwright verified customer non-disclosure and cross-venue partner denial. Four service tests passed; 25 E2E tests passed. Migration `20261221250000_table_reservation_internal_notes` is additive. Rollback must retain notes and audit history.


## P2-001 addendum — reservation history/calendar implementation (2026-12-21)

Customer and partner table-reservation history now use bounded keyset pagination with a stable `(reservation_date, starts_at, id)` cursor and deterministic ordering. Customer filters include date range, start-time range, status and party size; partner filters include those dimensions plus an ownership/staff-scoped venue filter. The UI groups reservations by venue reservation date and supports incremental page loading. Migration `20261221270000_reservation_history_pagination` adds the corresponding customer and venue composite indexes. Automated cursor unit tests and customer/partner Playwright regression coverage have been added. The implementation is committed on the Draft PR branch. All four CI workflows passed on commit `9bd3277fa11779ea9efd13c9afc516eba6decdc0`: Database `50883543072`, Platform `50883543052`, Playwright `50883543235` (25 passed), and Production config `50883543246`; unit/route tests passed 145 cases.


## P1-012 addendum — verification auditability and profile completeness (2026-12-21)

The Draft PR branch now records every PostgreSQL venue verification status transition in an append-only audit table with reviewer identity, previous/new status, reason and timestamp. Status update and audit insertion are atomic under a row lock. UPDATE, DELETE and TRUNCATE are blocked by database triggers. Admins can inspect the latest 50 events; public catalog APIs do not disclose the audit history or internal reasons. The admin venue list displays completeness across seven customer-facing profile fields. This score is informational and is not treated as legal verification.

Migration `20261221280000_venue_verification_audits`. All four CI workflows passed on commit `65d311db9540b62580bf2af76e953016079777d8`; 149 unit/route tests and 25 browser tests passed. **Photo moderation remains open** and is the next P1-012 action.


## P1-012 addendum — cover image moderation (2026-12-22)

**Status: REMEDIATED on the Draft PR branch.** The approved public cover remains in `venues.cover_url`; a replacement candidate is stored separately in `cover_image_pending_url`. New partner submissions become PENDING, but the prior approved image remains visible. Approval promotes the candidate; rejection clears only the candidate. Partner submission/removal and admin decisions are recorded in append-only actor-attributed media audit events. Partner and admin UI expose pending state only to authorized users. Public catalog and discovery APIs return only the approved cover URL. Migration: `20261221300000_venue_cover_image_pending_candidate`. All four CI workflows passed on `02fb9ed3839ebc94739533c093f22743938e91cd` (Database `50985966234`, Platform `50985966313`, E2E `50985966268`, Production `50985966242`; 26 browser tests). No production migration or live pilot was performed.

## P1-007 addendum — venue-specific no-show grace (2026-12-22)

The maintenance handler and partner no-show endpoint use the venue's configured grace period from reservation start (default 15 minutes only when no policy row exists). PostgreSQL-backed integration coverage invokes the authenticated maintenance handler and verifies that a reservation 10 minutes after start is eligible at a venue configured for 5 minutes but remains CONFIRMED at a venue configured for 30 minutes. A reservation already SEATED remains unchanged. The conditional update still requires the reservation to be CONFIRMED and past its eligibility instant, preventing maintenance from overwriting a completed check-in transition.

All four CI workflows passed on `f943ed75c02ea9d325248072544a5de40ab89f6d`: Database `50987994062`, Platform `50987994072`, Production config `50987993888`, Playwright `50987994170`. This closes the technical test gap, not the business-policy decision: the 15-minute default remains provisional until restaurant operators approve it. No production migration or pilot was performed.

## Next technical focus — IS-P1-008 partner operational analytics

Audit the persisted booking, table-reservation, payment and waitlist records and add only source-backed metrics with explicit denominators. Cancellation/no-show status rates and repeat completed customers are candidates. Discovery conversion, table utilization and waitlist conversion must remain unreported unless the necessary funnel events, operating-hours denominator and offer history are persisted. Gross paid amounts must remain explicitly labelled gross, not net revenue.


## P1-008 addendum — partner operational analytics (2026-12-22)

Partner analytics now includes table-reservation status counts, cancellation/no-show rates, repeat completed customers, venue-local peak reservation start hour, and current waitlist status counts. The cancellation/no-show denominator is all confirmed-or-later reservations (`CONFIRMED`, `SEATED`, `COMPLETED`, `CANCELLED`, `NO_SHOW`); HELD and EXPIRED holds are excluded. Repeat customers are account-identified users with at least two completed table reservations in the selected period; anonymous walk-ins are excluded. Peak hour uses the venue's IANA time zone, includes confirmed/seated/completed/cancelled/no-show starts, and resolves ties to the earlier hour. Waitlist values are current status counts, not conversion. Gross payment is labelled gross and is not net venue revenue.

PostgreSQL integration coverage verifies status denominators, repeat-customer grouping, waitlist status counts, and venue-local peak hour for Asia/Baku and UTC, including inclusive date filtering. Unit tests cover metric definitions and tie handling. No schema migration was required. All four CI workflows passed on `de5cab9d64e13bb08915139cd3a4758a990abe28`: Database `50989942547`, Platform `50989942539`, Production `50989942468`, Playwright `50989942462`.

Discovery-to-booking conversion is not supported by persisted funnel events. Waitlist conversion is not supported by offer/acceptance event history. Table utilization remains open until opening hours, special closures, overnight intervals, active table inventory, and reservation occupancy can be combined into a validated venue-local available-table-minute denominator. Do not publish any of those unsupported metrics as estimates.


## P1-008 addendum — table utilization denominator review (2026-12-22)

Table utilization is deliberately not reported. `OpeningHour` and `SpecialOpeningHour` store the current schedule, including overnight intervals and venue timezone, but do not preserve historical schedule revisions or past closure overrides. `RestaurantTable.isActive` is current state and has no activation/deactivation history. Although reservation occupancy intervals are persisted, historical available-table-minutes cannot be reconstructed reliably after schedules or table inventory change. A percentage using today's active table count against historical hours would be misleading. No migration was added.

## Next P1 decision — IS-P1-009 commission policy

The mock venue-application path assigns 800 bps (8%) while PostgreSQL `Venue.commissionRate` defaults to 10.00% (1000 bps). Firestore fixtures also include explicit 800/1000/1200 bps values. The payment SQL consumes the persisted venue rate, so this difference can affect platform and venue economics. Do not normalize the values until the platform owner approves the commercial rate. First finish tracing every mock/Firestore/PostgreSQL default and payment/refund calculation; then either use an explicit centrally configured rate or require an explicit per-venue rate. No rate change is authorized by this audit.


## P1-009 addendum — commission and refund-flow trace (2026-12-22)

The commission mismatch is confirmed: mock venue application creates a pending venue at 800 bps (8%); mock seed data contains 800/1000/1200 bps; Firestore has two 800-bps defaults; PostgreSQL `Venue.commissionRate` defaults to 10.00% (1000 bps). Admin updates accept 0–10000 integer basis points. PostgreSQL payment settlement reads the venue's current rate at payment time, rounds commission to two decimal places, and persists gross, commission and net venue amounts on the payment.

Refund rows track gross refund amounts and payment/refund status. The existing schema does not establish a separate commission-clawback or venue-settlement ledger. No rate or refund-accounting change is made: selecting 8% or 10%, or deciding how commission is reversed on refunds, requires platform-owner/finance approval. P1-009 remains open as a commercial policy decision.

## Next technical item — P2-002 QR check-in UX

Inspect current customer token display, partner check-in UI and browser capabilities. Implement local accessible QR rendering and staff scanning with manual fallback only if a vetted implementation is available; keep server-side single-use token validation authoritative. Do not transmit private QR tokens to a third-party QR image service.


## P2-002 addendum — QR rendering and scanner (2026-12-22)

Customer reservation details render the server-issued single-use token as an accessible local SVG using Project Nayuki's MIT QR Code generator, pinned to upstream commit `9a217d443937f60cc56c1458c39a211d7f2d3af5`. The license header is retained in the source and attribution is recorded in `docs/THIRD_PARTY_NOTICES.md`. No QR token is transmitted to an external image-generation service.

Partner staff can scan with the browser `BarcodeDetector` API where supported. The scanned token populates the manual confirmation field and staff must explicitly submit. Camera denial, unsupported browsers and camera errors retain the manual token path. Server-side SHA-256 verification, single-use consumption and tenant authorization remain authoritative. No migration or runtime dependency was added.

Unit, lint, TypeScript, PostgreSQL integration, customer QR render E2E and partner camera-scan/check-in E2E passed on `cc52c461fe60f9ec084a82e4619a4719a68452eb`: Database `50992750685`, Platform `50992751147`, Production `50992750687`, Playwright `50992750702`. Physical Android/iOS camera permissions, Safari/Firefox behavior and full accessibility review remain unverified.


## P2-003 addendum — responsive and keyboard QA (2026-12-22)

Playwright now covers customer and partner reservation/check-in views at 320, 375 and 430 CSS-pixel widths. Partner mobile coverage asserts the QR scanner region and manual token field remain visible without horizontal overflow. Keyboard smoke checks activate customer QR reveal with Enter and verify keyboard editing of the partner token field. All 28 browser tests passed; all four CI workflows passed on `b61caa15a1ec5b8406ba5004b6102e7006f06434`: Database `50993477376`, Platform `50993477277`, Production `50993477481`, Playwright `50993477275`.

This does not establish WCAG 2.2 AA conformance. Physical iOS/Android devices, VoiceOver/TalkBack/NVDA, Safari/Firefox and reduced-motion validation remain open.
