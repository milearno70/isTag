# IS-TAG Implementation Progress

**Updated:** 2026-12-21  
**Working branch:** `audit/product-transformation-2026-12`  
**Base:** `main` at `8d94f54530a145018ff575b127f82964ba0129c4`  
**Revalidated head:** `89679415212f1045b6771d014c8487e79ee4e6dc` (application/test head; documentation checkpoint follows)

## Completed in this execution

- [x] Confirmed repository metadata, default branch, permissions and current main SHA.
- [x] Inventoried the recursive repository tree, API route families, Prisma migrations/schema, tests, workflows, deployment assets and existing technical reports.
- [x] Inspected table reservation creation/availability, waitlist join/accept/cancellation, maintenance, payment webhook/refund, authentication/authorization, Prisma repository, production Compose and CI workflows.
- [x] Confirmed the audited main commit has successful Database integration, Production configuration validation, Restaurant Platform Validation and Playwright E2E workflows.
- [x] Created `docs/COMPREHENSIVE_AUDIT.md`.
- [x] Created `docs/SECURITY_REVIEW.md`.
- [x] Created `docs/PRODUCTION_READINESS.md`.
- [x] Created `docs/SYSTEM_ARCHITECTURE.md`.
- [x] Recorded this progress file.
- [x] Serialized same-key table reservation attempts with a PostgreSQL transaction-scoped advisory lock before reading idempotency state or availability.
- [x] Re-read a winning idempotency row after a unique-key race from any non-cooperating writer.
- [x] Added customer-note equality to idempotency payload comparison.
- [x] Stopped classifying unrelated P2002 unique violations as table availability conflicts.
- [x] Added a Playwright regression test that submits two identical table reservation requests concurrently and expects one creation plus one replay.
- [x] Added a PostgreSQL partial unique index for equivalent active waitlist requests; migration aborts rather than deleting/rewriting pre-existing duplicate customer records.
- [x] Updated waitlist join to re-read the winning active entry after a unique-index race.
- [x] Added customer-owned waitlist cancellation; cancelling an OFFERED entry releases its unaccepted HELD table reservation in the same transaction.
- [x] Added Playwright coverage for concurrent waitlist joins, duplicate replay, customer leave and idempotent repeated cancellation.
- [x] Replaced per-slot availability COUNT queries with one eligible-table/reservation read per requested Baku day and in-memory half-open interval calculations.
- [x] Added pure interval-overlap unit tests and PostgreSQL-backed availability E2E coverage before/after a real reservation.

## Verified priority defect

- [x] **IS-P0-001 — Same-key concurrent table reservation replay.** PostgreSQL transaction-scoped advisory-lock serialization and canonical payload replay checks are implemented. The new concurrent Playwright regression test passed against disposable PostgreSQL/Redis in CI (two concurrent identical POSTs: one 201 creation, one 200 replay, same reservation ID).

## Additional implementation work still open

- [x] Make waitlist join deduplication race-safe with a migration and safe duplicate handling.
- [x] Add customer waitlist leave/cancel endpoint.
- [x] Implement maintenance-time expiry handling that locks expired offers with `FOR UPDATE SKIP LOCKED`, expires the matching temporary table hold, and attempts a FIFO promotion to the next compatible waiter on the same table/interval.
- [x] Serialize customer offer acceptance against maintenance expiry by locking the same waitlist row before confirming the HELD reservation; stale offers are expired consistently.
- [x] Keep an expired offer as a retry marker when another active reservation temporarily occupies its table; maintenance can retry promotion after that reservation clears.
- [x] Exclude waitlist holds from the global HELD-expiry update so maintenance and customer acceptance follow the same waitlist-row-then-reservation lock order.
- [x] Extend the PostgreSQL-backed browser scenario to verify a conflicting reservation delays promotion, then cancellation allows FIFO promotion under concurrent maintenance.
- [x] Add explicit SMS consent preferences; opt-in requires a verified phone number and records consent timestamp/source.
- [x] Add a PostgreSQL transactional outbox trigger so eligible booking, payment and waitlist notifications enqueue SMS delivery only when the user has opted in.
- [x] Add a leased, bounded SMS dispatcher using `FOR UPDATE SKIP LOCKED`, Twilio and HTTPS webhook adapters, request timeouts, retry backoff and DEAD-letter state after five failed attempts.
- [x] Cancel pending SMS deliveries transactionally when a customer opts out; already PROCESSING sends cannot be recalled.
- [x] Add customer API and PostgreSQL E2E coverage for opt-in, outbox creation, opt-out cancellation and suppression of later deliveries.
- [x] Document SMS provider configuration, consent requirements, retry semantics, at-least-once delivery limitations and operational monitoring in `docs/NOTIFICATION_DELIVERY.md`.
- [x] Add admin-only paginated SMS delivery monitoring with status counters, masked recipient numbers and recent replay audit events.
- [x] Add a controlled DEAD-letter replay endpoint requiring an operator reason and explicit duplicate-delivery acknowledgement.
- [x] Record every manual replay in an append-only audit table within the same transaction as the queue state reset.
- [x] Add the SMS queue and DEAD-letter replay controls to the Super Admin dashboard.
- [x] Add PostgreSQL-backed admin E2E coverage for masked monitoring, duplicate-risk acknowledgement and audit persistence.
- [ ] Add operator role separation (read-only support vs replay-capable super-admin) before delegating access to support staff.
- [ ] Add audit retention/export policy and alerting for DEAD count, oldest PENDING age and repeated provider failures.
- [x] Add automated worker tests for provider misconfiguration, successful webhook delivery, transient provider failure/backoff and DEAD-letter transition.
- [x] Classify provider HTTP failures: permanent 4xx responses dead-letter immediately; 408/425/429 and 5xx remain retryable.
- [x] Fence worker completion/failure updates with the claimed lease timestamp so a stale worker cannot overwrite a reclaimed delivery.
- [x] Revalidate verified-phone state and explicit SMS consent in the PostgreSQL claim query; cancel pending and expired-lease jobs when eligibility has been revoked.
- [x] Add unit tests for timeout retry, permanent 4xx, 429 rate-limit retry, expired PROCESSING lease reclamation and stale-worker update rejection.
- [x] Add automated coverage for network timeouts, 4xx classification and stale PROCESSING lease reclamation.
- [x] Add a customer-facing settings UI explaining SMS purpose, frequency, charges and opt-in/opt-out controls.
- [ ] Add verified email identity and explicit email consent before enabling email delivery.
- [ ] Add and pass PostgreSQL concurrency/integration coverage for simultaneous maintenance runs, multiple waiters, and conflicting reservations; do not treat the promotion feature as fully verified until these tests pass.
- [x] Optimize availability calculation to avoid one database count query per time slot; one bounded relation query now feeds all 30-minute slot calculations.
- [ ] Define overnight opening hours, turnover buffers and no-show grace with restaurant operators.
- [ ] Add allocation explanation and auditable staff reassignment only after domain policy is agreed.
- [ ] Expand partner analytics with well-defined, source-backed metrics.
- [x] Add the transactional SMS outbox, customer opt-in/out, provider worker, DEAD-letter monitor and controlled replay; live provider sandbox validation remains a release gate.
- [ ] Verify optional table deposits in provider sandbox if pilot partners require them.
- [ ] Complete venue verification audit trail/profile completeness.
- [ ] Run mobile/accessibility QA and real device/browser coverage.
- [ ] Run staging Stripe/Epoint/SMS tests, off-host backup restore and legal review.
- [ ] Conduct an authorized restaurant pilot.

## Tests and evidence

- GitHub Actions for the idempotency-only commit `113aba76bc0d38a5c04a0b458df96c5af982ec41` passed all four workflows (runs `50768911893`, `50768912039`, `50768912021`, `50768911966`); Playwright reported 15 passed and explicitly passed the concurrent booking replay regression.
- GitHub Actions for the waitlist integrity commit `f4487a1be7d0a0a82c517b8d03900fdb24f8da65` passed all four workflows (runs `50769715587`, `50769715315`, `50769715368`, `50769715376`); 16 Playwright tests passed.
- GitHub Actions for the availability optimization commit `8a51de6f4d1b8ccbf212c73093f53ae93d0c04b4` passed all four workflows:
  - Database integration checks: run `50770527623`, success.
  - Production configuration validation: run `50770527529`, success.
  - Restaurant Platform Validation: run `50770527712`, success.
  - Playwright E2E: run `50770527631`, success; 17 tests passed, including table availability before/after a PostgreSQL reservation, concurrent idempotency replay, and concurrent waitlist join/cancel.
- The waitlist partial-index migration deployed successfully in disposable PostgreSQL CI. Lint, TypeScript, unit/route tests, PostgreSQL integration/concurrency checks, production build, API authorization scan, backup encryption round-trip, Redis AOF recovery, Compose validation and production image builds passed in the configured workflows.
- Local runtime tests were not executed in this chat environment; validation evidence is from GitHub Actions disposable environments. No live provider or production environment was used.
- No live payment, SMS, production deployment, off-host backup restore or restaurant pilot has been verified.

## Current implementation note

The maintenance handler now processes expired waitlist offers individually. The accept endpoint locks the same waitlist row before converting a HELD reservation to CONFIRMED, preventing expiry and acceptance from both winning. It uses row-level skip-locked selection for both expired offers and the next FIFO-compatible waiter, expires the old waitlist entry and associated HELD reservation, checks table availability, then creates a 10-minute hold and in-app notification for the next customer in the same transaction. The existing PostgreSQL table-overlap exclusion constraint remains the final concurrency guard. CI for commit `bc0d91527882e042f5f3e525c6b246b8407df7e9` is running; integration and concurrent maintenance coverage are not yet confirmed. Review CI results and add targeted tests before marking this priority complete.

- [x] Expose phone-verification state from the notification preferences API and add customer-facing SMS consent controls in Profile → Account Settings.
- [x] Explain service-message scope, carrier charges and the limits of opt-out in the customer settings UI.
- [x] Extend the PostgreSQL-backed customer E2E test to toggle SMS consent through the actual settings UI and verify persistence.


## SMS worker hardening — 2026-12-21

- Added provider error classification. Permanent HTTP 4xx failures are sent to DEAD immediately for operator review; HTTP 408, 409, 425, 429 and 5xx remain retryable. Network errors and AbortSignal timeouts remain retryable and continue through bounded exponential backoff.
- Added lease fencing to both success and failure state updates using the `locked_at` value returned by the claim query. A late response from a worker whose lease was reclaimed now affects zero rows and is not counted as a delivery/retry/dead transition.
- Expanded unit tests for timeout, permanent 400, retryable 429, expired PROCESSING lease reclamation and stale-worker update rejection.
- The latest changes are on the Draft PR branch. Fresh CI for the current head is required; mocked unit tests are not a substitute for a real provider sandbox or PostgreSQL multi-worker integration test.


## SMS consent audit hardening — 2026-12-21

- Added a PostgreSQL-backed consent event history for explicit SMS grants and revocations, written atomically with preference changes.
- Repeated opt-in requests now preserve the original consent timestamp; a fresh timestamp is created only when consent is granted after a revocation.
- Added E2E assertions for grant/revoke audit persistence, including the customer settings switch. Consent audit fixtures are cleaned up by the test.
- The consent history is separate from delivery replay audits. It does not claim legal compliance by itself; retention, privacy notice wording and jurisdiction-specific review remain release gates.

- Added real-PostgreSQL integration coverage for consent revocation while a delivery is pending or has an expired PROCESSING lease, and for a phone becoming unverified before dispatch.

## Reservation, payment and admin operations hardening — 2026-12-21

- Fixed a waitlist expiry race: maintenance now waits for a concurrent customer acceptance transaction to release the offered-entry row instead of skipping it and leaving an expired offer in `OFFERED` until the next cron invocation. The next-waiter selection still uses `SKIP LOCKED` to avoid duplicate promotion.
- Serialized QR check-in against reservation cancellation and competing scans by locking the reservation row first, re-reading current reservation and QR state inside the transaction, and committing QR consumption with the `SEATED` transition. A QR cannot check in a reservation that is no longer `CONFIRMED` or whose reservation end time has passed.
- Added a concurrent-scan Playwright scenario proving exactly one request consumes a QR token.
- Customer and partner table-reservation cancellations now commit the status transition and customer notification in one PostgreSQL transaction; notification failure can no longer leave a silent successful cancellation.
- Waitlist cancellation now locks the waitlist row before its temporary reservation, matching acceptance and expiry-maintenance lock order and reducing deadlock risk during simultaneous accept/cancel/expiry operations.
- Checkout identifier validation preserves safe opaque Firebase document IDs as well as UUIDs, while rejecting path/control characters.
- Added stable Stripe Checkout idempotency per reservation, bounded the outbound request to 15 seconds, and reject malformed reservation IDs or non-positive amounts before provider calls.
- Replaced unbounded admin payment/refund reads with database-side pagination, deterministic ordering, count queries and strict page/pageSize validation.
- Added unit coverage for Stripe Checkout idempotency, trusted redirect validation, amount validation and sandbox isolation, plus E2E coverage for admin pagination boundaries.

**Validation caveat:** the previous head's Playwright run exposed the waitlist expiry race. The current head includes the fix and additional coverage; its fresh CI result is still required before closing the finding. Live Stripe/Epoint sandbox tests remain outstanding.


## Latest head verification — 2026-12-21

- Application-code commit covered by the latest full CI run: `2d2c1a76fc29a6d49244bfbd50d4af4ce427d138`.
- Subsequent documentation-only commits update progress, readiness and release-checklist records; they do not change application code or workflow configuration. Re-run CI on the final branch head before merge.
- All four required GitHub Actions workflows passed on the application-code commit above:
  - Database integration checks — run `50814973625`.
  - Production configuration validation — run `50814973531`.
  - Restaurant Platform Validation — run `50814973535`.
  - Playwright E2E — run `50814973859`.
- The Playwright mobile project explicitly selects Chromium with the iPhone 13 device/viewport profile, matching the browser installed in CI.
- The previously noted waitlist expiry/promotion and acceptance race fix is included in this head and the current full E2E workflow passed.
- The three documentation-only commits do not change application code or workflow configuration. Re-run CI on the final branch head before merge. This is CI evidence from disposable GitHub Actions environments, not proof of live provider, staging, physical-device, off-host recovery or pilot execution.
- Draft PR #13 remains open and unmerged. No production deployment or live payment/refund was performed.


## Phase 1 — final audit status (2026-12-21)

- [x] Revalidated the original main-branch audit findings against current branch source for reservation idempotency, waitlist deduplication/cancellation/promotion, availability query shape, partner analytics and notification delivery.
- [x] Updated `docs/COMPREHENSIVE_AUDIT.md` with current branch status, severity/finding disposition, limitations and current-head CI snapshot.
- [x] Updated `docs/SECURITY_REVIEW.md` with the current branch reference and CI qualification.
- [x] Preserved unresolved issues as OPEN, PARTIAL, POLICY DEPENDENT or NOT VERIFIED instead of marking them complete.
- [x] Phase 1 audit deliverables complete; implementation work proceeds in Phase 2 only after the audit baseline is recorded.

Current-head CI at this update: Database integration checks success (50815902820), Restaurant Platform Validation success (50815902843), Playwright E2E success (50815902948), Production configuration validation in progress (50815902993). Do not claim 4/4 green until the final run completes.


## Phase 2 — Critical fixes (completed)

- [x] **Payment callback trust boundary:** PostgreSQL locks the booking before replay lookup; repeated callbacks must match booking, provider, transaction ID, idempotency key and amount. The function executes in UTC because `expires_at` is a timezone-naive timestamp.
- [x] **Captured amount reconciliation:** exact deposit, full-total and outstanding-balance payments can settle a booking. A signed but mismatched, late, cancelled or completed charge is persisted and receives a refund request; it never confirms an invalid booking or silently discards a captured charge.
- [x] **Balance accounting:** remaining balance calculations exclude all non-rejected refund reservations (REQUESTED and PROCESSED), preventing pending refunds from being counted as money applied to the booking.
- [x] **Refund concurrency and state recovery:** a payment-scoped PostgreSQL advisory transaction lock serializes refund reservations before aggregate validation. The refund status trigger recalculates payment state after both successful and rejected refunds, restoring SUCCEEDED/PARTIALLY_REFUNDED when a refund is rejected. Cancellation now locks/cancels the booking before reading captured payments, closing the payment-vs-cancellation snapshot race; partially refunded payments remain eligible for cancellation refunds. The concurrency suite races multiple refunds against one captured payment and asserts that the aggregate cannot exceed the payment.
- [x] **Provider identity/currency:** Stripe webhook and return verification share the PaymentIntent-based idempotency key. Epoint webhook and return paths share the provider transaction ID key. Stripe and generic signed callbacks require AZN. Epoint checkout attempts persist their provider transaction ID in PostgreSQL, bind the return URL to an attempt UUID, and use the documented Get Status API `transaction` parameter; the checkout request fixes currency to AZN, while callback/status responses may omit currency and are rejected if they explicitly report another currency. Transient Epoint `new`/`server_error` states remain pending.
- [x] **Epoint attempt persistence:** added a PostgreSQL `payment_attempts` table with unique provider transaction IDs, booking ownership, AZN amount and lifecycle status. Checkout stores the attempt before redirect; return verification looks up the exact attempt, queries Epoint Get Status by its transaction ID (not the application order ID), and first reuses any webhook-persisted payment result. The return page retries transient `new`/`server_error` responses.
- [x] **Late/refund UI and lock lifecycle:** payment-return endpoints report pending refunds and booking status; the payment page distinguishes a captured-but-not-applied charge and retries transient Epoint status responses. Redis reservation locks are extended only when the database confirms the booking.
- [x] **OTP abuse controls:** OTP send and verify endpoints now have Redis-backed IP and phone rate limits in addition to per-challenge attempt and resend limits.
- [x] **Authorization source review:** PostgreSQL-backed sessions already resolve roles from the database in `redisState.getSession`; partner data operations are scoped to venue owners/staff.
- [x] **Final-head CI:** all four required GitHub Actions workflows passed on the same final application-code commit `047ffaff0ea97ca94b2737a99f39b33fcc42dd55`. Subsequent commits `c72024f` and `f0c470b` contain documentation updates only.
  - Database integration checks: [50827581693](https://github.com/milearno70/isTag/actions/runs/50827581693) — migrations, SQL integrity, PostgreSQL concurrency, lint, typecheck, unit tests, production build and DB integration passed.
  - Restaurant Platform Validation: [50827581106](https://github.com/milearno70/isTag/actions/runs/50827581106) — PostgreSQL, tests, concurrency and production build passed.
  - Production configuration validation: [50827581122](https://github.com/milearno70/isTag/actions/runs/50827581122) — ShellCheck, API route method audit, encrypted backup round-trip, Redis AOF recovery, production Compose validation and image builds passed.
  - Playwright E2E: [50827581134](https://github.com/milearno70/isTag/actions/runs/50827581134) — customer, partner and admin browser tests passed.

No production migration, live provider payment/refund, staging deployment or production deployment was performed. Draft PR #13 remains unmerged.

## Phase 3 — reservation domain separation (in progress)

- [x] Confirm and preserve separate event/hall `Booking` and restaurant `TableReservation` aggregates; event slot/menu/deposit logic is not merged into restaurant table logic.
- [x] Add separate `TableReservationPolicy` model and PostgreSQL migration; keep event `CancellationPolicy` independent.
- [x] Add partner-scoped GET/PUT API for restaurant-specific duration, no-show grace and customer cancellation cutoff.
- [x] Enforce configured duration bounds in table availability and reservation creation; use the policy default when availability is requested without an explicit duration.
- [x] Enforce no-show grace from reservation start and customer cancellation cutoff; partner staff retain a pre-start cancellation override.
- [x] Add pure policy helper boundary tests.
- [x] Add partner E2E coverage for policy read/write and invalid policy rejection; expand customer cancellation cutoff route tests.
- [x] Add dedicated partner UI and customer-facing policy disclosure.
- [ ] Align scheduled no-show maintenance with the per-venue grace setting.
- [x] Implement a database-enforced table turnover/cleaning buffer with trigger-maintained `blocked_until`, exclusion constraint, availability projection and regression tests.
- [x] **Overnight opening hours and venue timezone:** added `Venue.timeZone` (IANA identifier, existing venues default to `Asia/Baku`) via additive migration `20261221220000_venue_time_zone`; partner weekly and special-hours APIs validate IANA zones and accept overnight close times; availability includes the after-midnight tail of the previous service day; reservation and waitlist creation validate venue-local date/time and respect current-day special closures. DST gaps are rejected and ambiguous fall-back times choose the earlier instant.

- [ ] Implement a separate table-reservation payment/deposit/refund lifecycle before enabling table deposits.
- [x] Run all four CI workflows on the Phase 3 head; database integration, platform validation, production configuration and Playwright E2E all passed.
- [ ] Obtain restaurant-operator approval for policy defaults and complete external staging/pilot gates.

See `docs/FEATURE_IMPLEMENTATION_REPORT.md` for feature-by-feature evidence and limitations.


## Phase 3 — overnight opening hours verification (2026-12-21)

- **Status: COMPLETED.** Final application-code commit: `46f04eb50b0a574541490e159828f447f6d0a99f`.
- **Schema:** additive `venues.time_zone` column, `VARCHAR(64) NOT NULL DEFAULT 'Asia/Baku'`; no existing venue rows or reservations were deleted or rewritten.
- **Behavior:** weekly and special opening intervals support close-after-midnight; venue-local time is converted with IANA rules; availability includes the previous day's overnight tail; reservation and waitlist validation use the same venue-local boundaries; a special-hours override on the selected date suppresses the prior-day tail.
- **Tests:** unit tests cover 18:00–02:00 intervals, reservation crossing midnight, closing boundary rejection, Baku UTC conversion, spring-forward nonexistent time, fall-back ambiguous time and calendar-day arithmetic. PostgreSQL migrations, SQL integrity, concurrency, lint, TypeScript, unit/route tests, production builds and Playwright customer/partner/admin tests passed.
- **CI on final application commit:** Database integration checks [50860359520](https://github.com/milearno70/isTag/actions/runs/50860359520), Restaurant Platform Validation [50860360397](https://github.com/milearno70/isTag/actions/runs/50860360397), Playwright E2E [50860359695](https://github.com/milearno70/isTag/actions/runs/50860359695), Production configuration validation [50860359553](https://github.com/milearno70/isTag/actions/runs/50860359553) — all **success**.
- **Rollback:** application rollback may leave the additive timezone column unused. Do not drop the column automatically after partners configure time zones; preserve configured values. A schema rollback requires an explicit export and data-retention decision.
- **Boundary:** repository/CI verification only. No production migration or live venue pilot was performed.


## Phase 3 — staff walk-in registration verification (2026-12-21)

- **Status: COMPLETED.** Application commit: `b9f5a81317a311a4b3f8cd8ea3dfba9f2517b405`.
- **Schema:** additive migration `20261221230000_walk_in_reservations`; nullable reservation customer relation; guest name/phone, source and creator fields; actor-attributed reservation audit table. Existing customer reservations remain linked and default to `source=CUSTOMER`.
- **Authorization:** requires partner session and database role `VENUE_ADMIN` or `VENUE_STAFF`; venue must be APPROVED and owned by or assigned to the acting staff member.
- **Behavior:** best-fit table allocation, current venue-local opening-hours check, duration and turnover policy, DB overlap constraint, idempotency replay; new walk-ins are immediately `SEATED` and audit event is written in the same transaction. No customer account is invented and no SMS is sent.
- **Regression handling:** nullable customer IDs are handled in partner reservation display, customer-only notifications and loyalty maintenance.
- **Tests:** PostgreSQL integration test covers guest record and actor audit; Playwright covers partner UI and list. CI all success: Database 50862872323, Platform 50862872379, Playwright 50862872328, Production configuration 50862872313.
- **Rollback:** do not restore `user_id NOT NULL` while walk-in rows exist. Preserve guest fields and audit rows; any conversion to customer accounts requires a separate consent-aware migration.
- **Boundary:** no production migration or live restaurant pilot was performed.


## Session checkpoint — 2026-12-21

- **Working branch:** `audit/product-transformation-2026-12` (Draft PR #13); no merge or push to `main` was performed.
- **Latest application commit:** `b9f5a81317a311a4b3f8cd8ea3dfba9f2517b405` — walk-in workflow and tests. **Latest documentation commit:** `77185749d20a32021f2e5b53360988477c57b7ba`.
- **Completed in this session:** P1 overnight hours/timezone; P1 staff walk-in registration with actor audit. All four workflows passed on the latest application commit: Database integration 50862872323, Platform validation 50862872379, Playwright E2E 50862872328, Production configuration 50862872313.
- **Current next item:** P1 customer and partner reservation modification (date, time, party size) with no double booking. No implementation changes for this item have been started.
- **Exact next action:** inspect customer/partner authorization and reservation status/cutoff rules, then add a shared transactional modification service that locks the reservation row, validates venue-local current/previous-day opening hours, reallocates a best-fit table excluding the reservation being modified, relies on the PostgreSQL exclusion constraint for race safety, and writes an actor-attributed `RESERVATION_MODIFIED` audit event. Add customer and partner PATCH routes, tests and both UI journeys.
- **Unfinished changes:** none. All changes from the two completed items are committed. The additive migrations are `20261221220000_venue_time_zone` and `20261221230000_walk_in_reservations`.
- **Release posture:** not production-ready. No production migration, live provider sandbox transaction, staging deployment, legal review or restaurant pilot was performed.


## P1 — customer and partner reservation modification (2026-12-21)

- **Status: COMPLETED.** Implementation commit: `e10bdb72913014820d86b192eda8f7861a265e85`.
- Added customer `PATCH /api/v1/table-reservations/:reservationId` and partner `PATCH /api/v1/partner/table-reservations/:reservationId`. The server derives the database identity from the authenticated session; customers can modify only their own reservation, while partners must own or be assigned to the reservation's venue with a database `VENUE_ADMIN` or `VENUE_STAFF` role.
- Uses a PostgreSQL row lock for the target reservation and a serializable transaction. Revalidates current state after lock, disallows edits to past, terminal and seated reservations, and keeps customer walk-in access denied. Concurrent competing edits are protected by the existing exclusion constraint and return conflict responses.
- Date and wall-clock time are interpreted in the venue's IANA timezone (not the visitor's browser timezone). Overnight intervals are supported through the existing opening-hours helper. Existing duration policy and turnover buffer apply. The service finds a best-fit available table excluding the reservation being modified and atomically updates table, date, start/end, blocked-until and party size.
- Every successful edit writes a `RESERVATION_MODIFIED` audit event with actor ID and before/after date, time, party size and table ID. The customer receives an in-app booking-update notification in the same transaction.
- Customer and partner reservation screens now expose edit forms for future confirmed bookings; UI converts display values using each venue's configured timezone.
- **Schema:** no schema change; reused existing `table_reservation_audits` table. No migration required. **Rollback:** revert the application commit/routes/UI only; preserve audit events and reservation data. No database rollback or data deletion is required.
- **Tests:** six focused service tests cover allocation, audit, customer ownership, partner ownership, unavailable capacity, exclusion conflicts and validation. CI all green on commit `e10bdb72913014820d86b192eda8f7861a265e85`: Database integration 50877719892, Platform validation 50877719809, Production configuration 50877719907, Playwright E2E 50877720009. Playwright: 25 passed, including customer and partner modification journeys.
- No production deployment, live payment/SMS provider test or restaurant pilot was performed.

## Session checkpoint — next P1 item

- **Current next item:** partner reservation actions — manual seating and completion, with actor/time audit. Confirmation/rejection is not required by the current business flow: customer reservations are created as `CONFIRMED` immediately, rather than entering a partner approval queue.
- **Exact next action:** inspect QR check-in state transitions, review verified-visit requirements and audit schema. Add a partner-only transactional status-action endpoint for manual `CONFIRMED -> SEATED` and `SEATED -> COMPLETED`, preserving QR single-use semantics and adding an actor-attributed audit event. Test ownership, invalid transitions, concurrent actions and customer review eligibility. Do not add approval states unless a real pending-approval state exists.
- **Unfinished changes:** none. Latest application commit is `e10bdb72913014820d86b192eda8f7861a265e85`; docs update follows separately.
- **Release posture:** not production-ready; external provider, staging, legal and pilot gates remain open.


## P1 — partner seating and completion actions (2026-12-21)

- **Status: COMPLETED.** Implementation commit: `5154e6536d6304318875cefc7673d63770b3d031`.
- Added partner-only `POST /api/v1/partner/table-reservations/:reservationId/status` with `SEAT` and `COMPLETE` actions. Backend requires a partner session and database `VENUE_ADMIN` or `VENUE_STAFF` role; the shared service verifies the actor owns or is assigned to the reservation venue.
- Uses reservation row locking and serializable transaction. Allowed transitions are only `CONFIRMED -> SEATED` and `SEATED -> COMPLETED`; invalid/replayed transitions return conflict. Each successful action atomically writes a `MANUAL_SEAT` or `MANUAL_COMPLETE` audit event with actor, from/to status and timestamp.
- QR check-in now writes `QR_CHECK_IN` with actor and `CONFIRMED -> SEATED` in the same transaction as one-time token consumption.
- Partner dashboard exposes manual seat and complete controls. Confirmation/rejection was not added: customer table reservations are automatically created as `CONFIRMED`; the current model has no pending partner-approval state.
- Verified-review integrity: removed review-request-side automatic completion of past `CONFIRMED` or `SEATED` table reservations. A customer can review a table visit only after partner completion; mere passage of scheduled end time does not create a verified visit.
- **Schema:** no schema change; existing `table_reservation_audits` table reused. **Rollback:** revert status route/service/UI and QR audit write only if needed; preserve existing audit events. Reverting the review gate would reintroduce the confirmed-without-visit review flaw.
- **Tests:** five focused service tests cover owner action, completion, unauthorized partner, invalid transition and malformed ID. Playwright covers QR check-in, partner completion, manual seat, manual completion and review eligibility before/after completion. All four CI workflows passed on commit `5154e6536d6304318875cefc7673d63770b3d031`: Database 50879557625, Platform 50879557517, Production configuration 50879557422, Playwright 50879557514 (25 passed).
- No production deployment or live restaurant pilot was performed.

## Session checkpoint — next P1 item

- **Current next item:** internal staff notes on reservations.
- **Exact next action:** inspect partner/customer reservation response shapes and staff/owner authorization patterns. Add an append-only internal-note model scoped to reservation and venue, with author and timestamp, migration, partner-only create/list endpoints and partner UI. Ensure customer reservation APIs and public responses never select or serialize internal note content. Test cross-venue denial, customer denial, note length validation, author attribution and no leakage to customer APIs.
- **Unfinished changes:** none. Latest application commit `5154e6536d6304318875cefc7673d63770b3d031`; docs update follows separately.
- **Release posture:** not production-ready; external provider, staging, legal and pilot gates remain open.


## P1 — internal staff reservation notes (2026-12-21)

- **Status: IMPLEMENTED; CI 3/4 passed, production configuration workflow pending at checkpoint.** Application commit: `8d1af2175c399465b4663c44ec53c02b7dcc71c7`.
- Added additive migration `20261221250000_table_reservation_internal_notes` and Prisma model `TableReservationInternalNote`. Notes are append-only, max 2,000 characters, with reservation, author and timestamp; indexes support reservation/author history.
- Added partner-only `GET/POST /api/v1/partner/table-reservations/:reservationId/notes`. Requests require a partner session and database `VENUE_ADMIN` or `VENUE_STAFF` role, then verify the actor owns or is assigned to the reservation venue. POST locks the reservation row, creates the note and writes an `INTERNAL_NOTE_ADDED` audit event with note ID (not note text) in one serializable transaction. GET returns at most the latest 100 notes.
- Partner reservation cards now have a private notes panel with author/time display and a 2,000-character input. Customer reservation GET/PATCH responses do not select or serialize internal notes; E2E verifies customer response has no note field/content and an unrelated partner receives 403.
- **Rollback:** revert routes/service/UI only; preserve note rows and audit history. Do not drop the notes table as a code rollback. Existing reservations are unaffected. No existing user data was rewritten.
- **Tests:** four service tests cover authorized list, append-only create/audit, cross-venue denial and body validation. Playwright E2E 25 passed on commit `8d1af2175c399465b4663c44ec53c02b7dcc71c7`. Database integration and Platform validation passed; Production configuration validation was still pending when this checkpoint was written.

## Session checkpoint — next P1 item

- **Current next item:** partner reservation dashboard calendar, filters, history and cursor pagination; customer reservation history pagination.
- **Exact next action:** inspect current GET query shapes and UI. Preserve current response compatibility while adding bounded cursor pagination and date/time/status/party-size filters for partner history and customer history. Add a calendar view based on venue timezone, loading/empty/error states, stable ordering and index-backed query plans. Add tests for cursor stability, invalid filters, tenant scoping, no duplicate/omitted rows across pages and customer ownership.
- **Unfinished changes:** none. Latest application commit `8d1af2175c399465b4663c44ec53c02b7dcc71c7`; documentation update follows separately.
- **Release posture:** not production-ready; external provider, staging, legal and pilot gates remain open.


## P2-001 — customer and partner reservation history/calendar (2026-12-21)

- **Status: IMPLEMENTED; all four CI workflows passed.** Application changes are committed on `audit/product-transformation-2026-12`; latest application/test commit: `52accf9730697387ff364f463fd1eca7ff31f27a`.
- Added bounded keyset pagination to customer `GET /api/v1/table-reservations` and partner `GET /api/v1/partner/table-reservations`. The response preserves the existing `items` property and adds `nextCursor`, `hasMore` and `pageSize`. Default page sizes are 25 for customers and 50 for partners; maximum is 100.
- Cursor is an opaque base64url tuple of `reservationDate`, `startsAt` and `id`. Queries use a strict lexicographic boundary in the correct direction and deterministic ordering with the ID tie-breaker. The API fetches one extra row to determine `hasMore`; malformed cursors and invalid page sizes are rejected.
- Customer filters: reservation date range, start-time range, status and party size. Partner filters: date range, start-time range, status, party size and venue. Partner venue filters are checked against the actor's owned/assigned restaurant set; cross-tenant venue IDs return 403.
- Customer and partner screens now group reservations under date headings using the venue's stored reservation calendar date, with filter controls and a bounded “load more” action. Customer start/end times are displayed in the venue IANA timezone. Empty and loading states remain visible.
- Added migration `20261221270000_reservation_history_pagination` and matching Prisma indexes on `(venue_id, reservation_date, starts_at, id)` and `(user_id, reservation_date, starts_at, id)`.
- Added cursor helper unit tests for round-trip, malformed/invalid dates and ascending/descending tuple boundaries. Added Playwright coverage for two-page customer history with no duplicate/omitted records, customer date/status/time/party-size filtering, partner venue/status/party-size filtering, invalid cursor/party-size rejection and cross-tenant venue denial.
- **Compatibility:** existing clients reading only `items` continue to work. No reservation rows are rewritten. Rollback should revert API/UI code but retain the additive indexes until query usage is assessed; dropping indexes is optional and must not affect reservation data.
- **Verification:** final CI passed on application/test commit `9bd3277fa11779ea9efd13c9afc516eba6decdc0`: Database integration `50883543072`, Restaurant Platform Validation `50883543052`, Playwright E2E `50883543235`, Production configuration `50883543246`. Unit/route suite: 145 passed; Playwright browser suite: 25 passed. Prisma validation, migrations, PostgreSQL integration/concurrency tests, lint, TypeScript and production build all passed. Intermediate failures exposed and corrected a regex escaping defect and three TypeScript integration issues; the successful run includes those fixes.

## Session checkpoint — next P1 item

- **Current next item:** venue verification audit trail and profile completeness (P1-012), after revalidating the existing verification routes, admin decisions, profile fields and public trust-badge behavior against the current schema.
- **Exact next action:** inspect the verification model/routes/admin UI and current audit/event tables. Define an append-only decision event that records actor, venue, previous/new status, reason and timestamp; ensure public APIs disclose only the approved verification state and never internal reviewer notes. Add completeness validation without changing existing venue data, then tests for authorized decisions, immutable audit history, incomplete profiles and public disclosure.
- **Unfinished changes:** no known code/test changes remain for this item. Draft PR #13 remains open and unmerged; no main-branch changes.
- **Release posture:** not production-ready. Live provider sandbox, staging deployment/migration, off-host backup restore, accessibility/physical-device QA, legal review and restaurant pilot remain external release gates.


- **Final test-fixture refinement:** partner pagination/filter E2E now narrows the query to the created walk-in's venue-local reservation date and exact start-time interval, avoiding interference from unrelated seeded reservations. Application/test head: `89679415212f1045b6771d014c8487e79ee4e6dc`.
- **CI status at checkpoint:** fresh four-workflow runs were triggered on the documentation checkpoint immediately before this final fixture refinement; some were cancelled by subsequent branch updates, and the database workflow also encountered an external ECR registry `Data limit exceeded` error on its first attempt. The database run was retried. Do not claim a green final-head CI result until a complete set of four workflows succeeds against the final application/test head.

- **CI evidence refreshed:** all four required workflows passed on `9bd3277fa11779ea9efd13c9afc516eba6decdc0` (Database `50883543072`; Platform `50883543052`; E2E `50883543235`; Production config `50883543246`).

## P1-012 — verification decision audit and profile completeness (2026-12-21)

- **Status: PARTIALLY REMEDIATED; audit trail and profile completeness are implemented. Photo moderation remains open.**
- Added PostgreSQL `VenueVerificationAudit` records with venue, actor, previous/new status, reason and timestamp. Decision update and audit insert execute in one row-locked transaction; database administrator role is revalidated as `SUPER_ADMIN`.
- Added database immutability triggers for UPDATE, DELETE and TRUNCATE. Venue and actor foreign keys use RESTRICT so referenced history cannot disappear through ordinary parent deletion.
- Added admin-only GET history endpoint, bounded to the latest 50 events. The admin dashboard shows actor, transition, timestamp and reason. Mock mode stores equivalent actor-attributed history in its persisted local store.
- Added a seven-field profile completeness score (name, description, district, address, phone, HTTPS cover image and cuisine tags), with missing fields shown to administrators. This is a content-completeness indicator, **not** a legal/business-document verification claim and does not automatically approve or reject a venue.
- Public catalog responses do not expose verification audit events, internal decision reasons or the admin-only profile completeness object. No public "fully verified" badge was added.
- Migration: `20261221280000_venue_verification_audits`. Tests: profile completeness unit tests, mock audit unit test, PostgreSQL integration test for atomic actor-attributed transitions and immutable audit rows, and admin Playwright coverage for audit visibility, completeness payload and anonymous denial.
- **CI:** all four workflows passed on commit `65d311db9540b62580bf2af76e953016079777d8`: Database integration `50886009915`, Restaurant Platform Validation `50886009879`, Production configuration `50886009829`, Playwright E2E `50886009978`. Unit/route tests: 149 passed; browser tests: 25 passed.
- **Remaining P1-012 work:** image/photo moderation. Partner cover-image changes are not yet held from public display pending admin review; no moderator decision/audit flow exists for cover images.

## Session checkpoint — next action

- **Current next item:** P1-012 photo moderation.
- **Exact next action:** inspect partner profile image update paths, all public venue read paths and existing upload/storage contracts. Add a backwards-compatible moderation state for cover images (existing approved images remain visible; newly changed images become pending), an admin review endpoint with actor/reason audit, and public API filtering that never exposes a pending/rejected cover image. Preserve the original URL for reviewer context without leaking it publicly, add tests for pending/rejected/approved transitions and partner ownership, then rerun all four CI workflows.
- Draft PR #13 remains open and unmerged. No main-branch changes. Production migration, live provider sandbox, staging deployment, backup restore, accessibility/device QA, legal review and restaurant pilot remain external release gates.


## P1-012 — cover image moderation hardening (2026-12-22)

- **Status: IMPLEMENTED; final CI pending.** Application commits: `047b6260b586237891c3515724efc8c68421ba77`, `93f55af95a6bca542aca97993baf663a9595d64e`, `cd18f3706310f94da5ed3d7cd90b701bd1d7a359`.
- Added additive `cover_image_pending_url` storage. `cover_url` now remains the published/approved asset while a replacement candidate is pending. Approval atomically promotes the candidate; rejection discards the candidate and leaves the previously approved cover visible.
- Partner submissions and removals now create actor-attributed `SUBMITTED`/`REMOVED` media audit events in the same database transaction as the profile update. Admin decisions retain row locking and append-only audit records; audit responses expose the action type.
- Partner profile UI reports pending/rejected state and distinguishes the approved public cover from the pending candidate. Admin review UI previews the candidate while showing the currently published cover separately.
- Public catalog and discovery APIs return only `cover_url`; the pending candidate URL is selected only in partner/admin endpoints and is never serialized publicly. Existing venues default to APPROVED and their current cover remains visible.
- Added migration `20261221300000_venue_cover_image_pending_candidate`, including a compatibility backfill for any already-pending candidate in a non-production environment.
- Updated Playwright moderation scenario to verify the previous approved cover remains public while a replacement is pending and after rejection, and that submission/decision events are present in the audit history.
- CI was triggered on the current branch head `cd18f3706310f94da5ed3d7cd90b701bd1d7a359`; final results are pending. Do not mark complete until all four workflows pass.
- No production migration, external image-hosting review or live venue pilot was performed.

## Session checkpoint — next P1 work

- Revalidate photo moderation CI and fix any failures before advancing.
- Then continue the remaining open P1/P2 audit findings and release gates from `docs/COMPREHENSIVE_AUDIT.md`; do not treat the platform as production-ready while staging/provider/legal/backup/accessibility/pilot gates remain open.


## P1-012 — cover image moderation: verified complete (2026-12-22)

- **Status: COMPLETED on Draft PR #13 branch.** Final application/test head: `02fb9ed3839ebc94739533c093f22743938e91cd`.
- Data model keeps the public approved asset in `cover_url` and stores an unreviewed replacement in `cover_image_pending_url`. Existing approved covers remain visible until approval; rejection clears only the candidate. Admin approval promotes the candidate atomically.
- Partner submissions and removals and admin decisions are recorded in append-only actor-attributed `VenueMediaAudit` rows. Partner updates lock and re-read the venue before applying media changes; review decisions serialize on the venue row.
- Public catalog/discovery reads serialize only the approved cover URL. The pending candidate is returned only to the authorized partner profile and admin review surfaces. The admin dashboard shows the pending candidate and current published image distinctly.
- Migration: `20261221300000_venue_cover_image_pending_candidate` (additive, with a backfill for previously pending development records). No production migration was run.
- Playwright verifies submission, public preservation while pending, approval, a subsequent rejected replacement, preservation after rejection, and the four audit actions. It also verifies partner special-hours controls on their actual route; the test now waits for venue controls to hydrate and uses a fixed future date so it cannot close the current service day.
- **Final CI: 4/4 passed** on `02fb9ed3839ebc94739533c093f22743938e91cd`: Database integration `50985966234`; Restaurant Platform Validation `50985966313`; Production configuration `50985966242`; Playwright E2E `50985966268` (**26 browser tests passed**). Earlier failures were corrected before this final run.
- No production migration, external image-hosting review, staging rollout or restaurant pilot was performed.

## Session checkpoint — next P1 item

- **Next item: IS-P1-007 — no-show grace policy verification.** The scheduled maintenance route and partner no-show route currently read each venue's `noShowGraceMinutes` and calculate eligibility from reservation start. The default remains 15 minutes and is still a provisional product policy until pilot operators approve it.
- **Exact next action:** add PostgreSQL-backed integration coverage that runs the authenticated maintenance handler against two venues with different grace values and verifies the shorter/longer boundary, while confirming a reservation already seated/check-in is not changed to NO_SHOW. Inspect and preserve the existing conditional status update so QR check-in and automated no-show cannot overwrite one another. Do not change the default grace without restaurant-operator approval.
- Draft PR #13 remains open and unmerged; no main-branch changes. Platform is not production-ready: staging deployment, provider sandbox verification, off-host backup restore, full accessibility/device QA, local legal review and a restaurant pilot remain release gates.


## P1-007 — venue-specific no-show grace verification (2026-12-22)

- **Technical status: IMPLEMENTED AND CI-VERIFIED; restaurant-operator policy sign-off remains OPEN.**
- Revalidated the scheduled maintenance handler and partner no-show endpoint. Both calculate eligibility from reservation `startsAt` plus the venue's `TableReservationPolicy.noShowGraceMinutes`, falling back to 15 minutes only when no policy row exists.
- Added PostgreSQL-backed coverage that invokes the authenticated maintenance handler with a valid cron bearer secret and persistence enabled. Two isolated venues use different configured grace periods (5 and 30 minutes); a reservation 10 minutes past start becomes `NO_SHOW` at the short-grace venue but remains `CONFIRMED` at the long-grace venue. A reservation already in `SEATED` remains unchanged.
- Preserved the conditional status update (`id` + `status = CONFIRMED` + eligibility timestamp) so maintenance cannot overwrite a QR/manual check-in that has already changed the reservation state. The partner no-show endpoint uses the same conditional transition.
- No schema change or migration was needed. The 15-minute default was not changed; it remains provisional until restaurant operators approve the operational policy.
- **Final CI: 4/4 passed** on application/test commit `f943ed75c02ea9d325248072544a5de40ab89f6d`: Database integration `50987994062`, Restaurant Platform Validation `50987994072`, Production configuration `50987993888`, Playwright E2E `50987994170`.
- No production migration, live provider transaction or restaurant pilot was performed.

## Session checkpoint — next P1 item

- **Next item: IS-P1-008 — partner operational analytics.**
- **Exact next action:** inspect the persisted booking, table-reservation, payment and waitlist event/status models and the existing partner analytics UI. Add only metrics with defensible source data and explicit denominators (starting with cancellation/no-show status rates and repeat completed customers where customer identity exists). Do not invent discovery-to-booking conversion, table utilization or waitlist conversion if the underlying event history/operating-hours denominator is not persisted. Keep gross payments explicitly labelled as gross, not net revenue.
- Draft PR #13 remains open and unmerged. No changes to `main`. Production readiness remains blocked on provider sandbox verification, staging deployment/migration, off-host backup restore, accessibility/device QA, local legal review and supervised restaurant pilot.


## P1-008 — partner operational analytics (2026-12-22)

- **Status: PARTIALLY IMPLEMENTED; source-backed metrics are CI-verified.**
- Partner analytics now reports table-reservation status counts; cancellation and no-show rates; identified repeat customers; venue-local peak reservation start hour; and current waitlist status counts. Existing event-booking, gross paid amount and review metrics remain.
- **Metric definitions:** cancellation/no-show denominator is all venue-confirmed-or-later reservations in the selected reservation-date range (`CONFIRMED`, `SEATED`, `COMPLETED`, `CANCELLED`, `NO_SHOW`). `HELD` and `EXPIRED` holds are excluded. Repeat customers are identified customer accounts with at least two `COMPLETED` table reservations in the selected period; anonymous walk-ins are excluded from that denominator. Peak hour is grouped by each venue's IANA time zone and includes confirmed, seated, completed, cancelled and no-show reservation starts. Ties resolve to the earlier local hour. Waitlist values are current status counts, not a conversion rate. Gross paid amount is explicitly labelled gross and is not presented as net venue revenue.
- Added a PostgreSQL-backed partner analytics API integration test with real venue/customer/reservation/waitlist fixtures, plus a PostgreSQL peak-hour test for Asia/Baku versus UTC and inclusive date-range boundaries. Added unit tests for metric denominators, zero-denominator null rates, repeat-customer qualification and deterministic peak-hour tie-breaking.
- No schema migration was needed. Discovery-to-booking conversion is not reported because impression/search funnel events are not persisted. Waitlist conversion is not reported because offer/acceptance event history is not persisted. Table utilization remains unimplemented until opening-hours, special closures, overnight intervals, active table inventory and reservation occupancy can be combined into a validated denominator.
- **Final CI: 4/4 passed** on commit `de5cab9d64e13bb08915139cd3a4758a990abe28`: Database integration `50989942547`, Restaurant Platform Validation `50989942539`, Production configuration `50989942468`, Playwright E2E `50989942462`. PostgreSQL analytics integration passed (4 DB integration files, 17 tests); general unit suite passed 146 tests; browser workflow passed.
- No production migration, live payment-provider transaction or restaurant pilot was performed.

## Session checkpoint — next P1 work

- **Continue IS-P1-008 only where the data model supports a defensible metric.**
- **Exact next action:** inspect `openingHours.ts`, `OpeningHour`, `SpecialOpeningHour`, `RestaurantTable`, `TableReservationPolicy` and reservation duration/turnover handling to determine whether table utilization can be calculated with a correct venue-local available-table-minute denominator. If closures, overnight spans or table availability cannot be represented accurately, leave utilization unavailable rather than showing a misleading percentage. Conversion and waitlist conversion remain blocked on persisted event history.
- Draft PR #13 remains open and unmerged. No changes to `main`. Production readiness remains blocked on staging deployment/migration, provider sandbox verification, off-host backup restore, accessibility/device QA, local legal review and a supervised restaurant pilot.


## P1-008 — table-utilization denominator review (2026-12-22)

- **Decision: DO NOT publish a utilization percentage from the current schema.**
- The schedule model has one current weekly interval per weekday plus one current special-date override. It supports overnight hours and venue IANA time zones, but does not version historical opening-hour edits or special-closure changes.
- Restaurant tables expose current `isActive` and `createdAt`, but no activation/deactivation history. A historical denominator of available table-minutes therefore cannot be reconstructed after table inventory or schedule changes.
- Reservation `startsAt`, `endsAt` and `blockedUntil` support occupied intervals, but they do not repair the missing historical available-table-minute denominator. Counting current active tables against past opening hours would create misleading utilization percentages.
- No schema change was made. Table utilization remains unavailable until schedule and table-inventory history are persisted (or the product explicitly scopes the metric to a future/current projection with clear labelling).

## Session checkpoint — next P1 decision

- **Next item: IS-P1-009 — commission default reconciliation.**
- **Exact next action:** trace all mock, Firestore and PostgreSQL commission defaults and all payment calculations. Document the precise parity mismatch and identify whether a central configured rate can remove implicit defaults without selecting a commercial percentage. Do not silently change 8% or 10%; the platform owner must approve the commission policy before any migration or default change.
- If the commission decision is blocked, continue technical work on P2-002 QR rendering/scanning without changing payment economics.


## P1-009 — commission default and financial-flow trace (2026-12-22)

- **Status: VERIFIED POLICY BLOCKER; no rate change made.**
- Mock venue application creates a pending venue with `commissionBps: 800` (8%). Mock seed data also contains 800, 1000 and 1200 bps. Firestore repository defaults in two creation paths to 800 bps.
- PostgreSQL `Venue.commissionRate` is `DECIMAL(5,2) NOT NULL DEFAULT 10.00`; the initial business-logic migration adds the 10.00% default and the 0–100% check. Admin commission updates accept integer basis points from 0 to 10000 and persist `commissionRate = commissionBps / 100`.
- PostgreSQL payment settlement reads the venue's current commission rate at payment time, rounds commission to two decimals, and persists `gross_amount`, `commission_amount` and `net_venue_amount` on the payment. The payment therefore preserves the applied rate's financial amounts, but no approved universal default is evidenced.
- Refund processing reserves/executes a gross refund amount and updates payment/refund status. The existing model does not establish a separate commission-clawback/venue-settlement ledger. That accounting treatment requires an explicit finance/product decision before changing calculations.
- **No code or migration change:** changing 8% to 10% (or vice versa) would select a commercial policy without authorization. The mismatch remains open until the platform owner approves the default and refund/commission accounting treatment.

## Session checkpoint — next technical item

- **Next item: P2-002 — end-to-end QR check-in UX.**
- **Exact next action:** inspect customer reservation QR-token display, server-side token issuance/consumption, partner dashboard and supported browser APIs/dependencies. Add accessible QR rendering and a staff scanning flow only with a vetted local QR implementation; preserve manual token entry as a fallback and keep server-side single-use validation authoritative. Do not send private QR tokens to third-party QR-generation services.
- Draft PR #13 remains open and unmerged. No changes to `main`. Commission policy approval, provider sandbox, staging, off-host backup restore, accessibility/device QA, local legal review and restaurant pilot remain external gates.


## P2-002 — end-to-end QR check-in UX (2026-12-22)

- **Status: IMPLEMENTED AND CI-VERIFIED; physical-device camera validation remains OPEN.**
- Added a locally generated accessible SVG QR code for the server-issued single-use reservation token. The QR encoder is Project Nayuki's MIT TypeScript implementation pinned to upstream commit `9a217d443937f60cc56c1458c39a211d7f2d3af5`; the complete upstream license header remains in the source and attribution is recorded in `docs/THIRD_PARTY_NOTICES.md`.
- Customer reservation details show the QR code and retain a copyable text-token fallback. No token is sent to a third-party QR generation service.
- Partner check-in now supports camera scanning through the browser `BarcodeDetector` API where available. A successfully scanned 64-character token is inserted into the manual confirmation field; staff must still submit the check-in action. Unsupported browsers, denied camera permission and camera errors retain manual token entry as a fallback.
- Server-side SHA-256 token verification, single-use consumption and tenant/venue authorization remain authoritative. No schema migration or new runtime dependency was needed.
- Added QR encoder unit coverage, customer QR-render Playwright coverage, and partner camera-scanner Playwright coverage with a mocked browser camera stream. The scanner E2E confirms a token is captured; the existing partner check-in E2E confirms server-side single-use behavior.
- **Final CI: 4/4 passed** on commit `cc52c461fe60f9ec084a82e4619a4719a68452eb`: Database `50992750685`, Platform `50992751147`, Production config `50992750687`, Playwright E2E `50992750702`.
- Physical Android/iOS camera permission tests, Safari/Firefox support checks and accessibility review remain outstanding. `BarcodeDetector` is not universal; manual token entry is the supported fallback.

## Session checkpoint — next P2 work

- **Next item: IS-P2-003 — mobile and accessibility QA.**
- **Exact next action:** extend responsive Playwright coverage to partner reservation/check-in pages at 320/375/430px, then add keyboard-only smoke checks for the customer QR reveal and partner manual/camera fallback flow. Do not describe this as a WCAG 2.2 AA audit; real screen-reader and physical-device testing remain external validation gates.


## P2-003 — responsive and keyboard accessibility smoke tests (2026-12-22)

- **Status: PARTIALLY VERIFIED; physical-device and screen-reader validation remain OPEN.**
- Extended Playwright mobile project coverage to partner reservation/check-in at 320, 375 and 430 CSS-pixel widths. The test asserts page availability, QR scanner region, manual token field and no horizontal overflow.
- Customer QR reveal is activated with keyboard focus + Enter. Partner scanner/manual token flow verifies keyboard selection, token entry and clearing without pointer interaction.
- **Playwright: 28 tests passed** on commit `b61caa15a1ec5b8406ba5004b6102e7006f06434`. All four workflows passed: Database `50993477376`, Platform `50993477277`, Production config `50993477481`, Playwright `50993477275`.
- This is responsive and keyboard smoke coverage only. It is not a WCAG 2.2 AA audit; real iOS/Android devices, VoiceOver/TalkBack/NVDA, Safari/Firefox and reduced-motion testing remain outstanding.

## Session checkpoint — next P2 work

- **Next item: IS-P2-004 — PostgreSQL backup and restore verification.**
- **Exact next action:** inspect `scripts/backup`, backup encryption tooling, production deployment runbooks and current CI checks. Add a disposable PostgreSQL dump/encrypt/restore smoke test to CI if the existing scripts support it. Keep real off-host object-storage copy and measured RPO/RTO as explicit staging/production gates; do not claim a restore drill until one is run against an actual off-host backup.


## Broad completion checkpoint — 2026-12-22

**Branch:** `audit/product-transformation-2026-12`  
**Reviewed PR head:** `67ab5dda3daa97d872b7f775fb78c0b63227f86f`  
**PR:** #13 (Draft; targets `main`; not merged)

This checkpoint consolidates the implementation status without treating repository work as proof of live operations.

### Technical implementation status

- **COMPLETED / CI-VERIFIED:** core customer discovery and venue pages; separate event/hall and restaurant-table reservation models; PostgreSQL persistence and migrations; availability and overlap protection; booking idempotency; customer/partner reservation create, modify, cancel and history flows; waitlist join/offer/accept/cancel/expiry handling; venue-local opening hours, timezone, duration and turnover policies; partner walk-ins; seating/completion/no-show controls; QR token issuance, local QR rendering, camera scanning where supported and manual fallback; payment/refund integrity controls for implemented event/hall flows; OTP and notification outbox controls; partner/admin workflows; venue verification and cover-image moderation; source-backed partner analytics; responsive/keyboard smoke tests.
- **PARTIALLY COMPLETED:** partner analytics (unsupported utilization and conversion metrics intentionally omitted); accessibility (automated responsive/keyboard coverage exists, but no full WCAG 2.2 AA or physical-device/screen-reader sign-off); QR scanning (browser support varies; manual fallback remains); backup/recovery (CI encryption/decryption and Redis persistence checks exist, but no real off-host restore drill has been evidenced).
- **BLOCKED — product/finance decisions:** commission policy differs between 8% mock/Firestore defaults and 10% PostgreSQL default; refund commission-clawback/settlement accounting has no approved policy. Do not silently choose a rate or invent accounting rules.
- **NOT IMPLEMENTED / NOT VERIFIED:** table-reservation deposit lifecycle as a separately approved business flow; discovery and waitlist conversion analytics without persisted funnel/event history; table utilization without historical schedule/inventory denominators; full demand forecasting/recommendation claims without validated data; physical iOS/Android camera testing; complete WCAG audit.

### Backup/recovery scope

Production-configuration CI includes an encrypted backup round-trip and Redis AOF recovery validation. This verifies the automated test path only. The following remain external: provisioned off-host storage, separate-host restore of a real encrypted archive, application-level post-restore checks, and measured RPO/RTO. Do not mark the external recovery gate complete until evidence is recorded.

### Current head CI evidence

All four required workflows completed successfully on reviewed PR head `67ab5dda3daa97d872b7f775fb78c0b63227f86f`:

- Restaurant Platform Validation — run `50994929240` — SUCCESS.
- Database integration checks — run `50994929372` — SUCCESS.
- Production configuration validation — run `50994929449` — SUCCESS.
- Playwright E2E — run `50994929318` — SUCCESS.

This is CI evidence on disposable infrastructure, not staging, live provider, production or pilot evidence.

### Release decision

**NOT PRODUCTION READY.** PR #13 remains Draft and unmerged. Remaining go-live gates: staging deployment and migration; Stripe/Epoint sandbox checkout, webhook and refund evidence; Twilio OTP/SMS delivery evidence; off-host backup restore and RPO/RTO; physical-device and screen-reader/WCAG review; approved commission/refund and operating policies; legal review; and a supervised restaurant pilot. Keep live payments and public launch disabled until the responsible owners sign off.


## P2-004 — automated encrypted PostgreSQL backup/restore verification (2026-12-22)

- **Status: CI IMPLEMENTED; external recovery remains OPEN.**
- Added `scripts/verify-postgres-backup.sh`: creates a disposable encrypted archive using age, validates its checksum, decrypts it, restores it into a separate temporary PostgreSQL database, and compares critical table/migration counts against the source. The temporary restore database and key material are cleaned up on exit.
- Added the backup verification to Database integration checks, including installation of age and use of the PostgreSQL 16 service container client.
- This validates encryption/decryption and a database restore inside CI. It does **not** establish off-host backup durability, separate-host recovery, key escrow, alerting, or measured RPO/RTO.
- **Remaining external work:** provision protected off-host storage, transfer an actual encrypted backup, restore it on a separate host/database, run application-level smoke checks, and record RPO/RTO.

## Latest documentation commit verification — 2026-12-22

- Branch: `audit/product-transformation-2026-12`; PR #13 remains Draft/open and unmerged.
- Latest documentation commit before this addendum: `d0cf9711152bf23a185dda29cbf80d13f1f14e6f`.
- Four PR workflows were triggered for that head and were still `in_progress` at the time of this update: Database integration checks (50998986206), Restaurant Platform Validation (50998986183), Production configuration validation (50998986319), and Playwright E2E (50998986094). Do not treat earlier green runs as verification of this later head.
- No production deployment, live provider transaction, external backup restore, legal approval or restaurant pilot is claimed.


## P2-005 — opening-hours boundary and DST regression coverage (2026-12-22)

- Added tests for overnight reservations ending exactly at closing time, starts before opening, invalid wall-clock/calendar values, and local-day lengths across spring-forward (23 hours) and fall-back (25 hours) DST transitions.
- Existing coverage already verifies overnight close semantics, previous-day overnight tails, venue-local Baku conversion, non-existent DST wall times, and deterministic earlier-instant selection for ambiguous fall-back times.
- These are regression tests for the existing IANA-time-zone implementation; they do not replace testing against every venue's real operating schedule or browser/device QA.
- Latest test-only commits: `ee36c9aaf94f25a9f74a2a7fde4ec6c83d98a85a` and `bed84d1c45ec2239508a7eb41a39d0a9555077a6`. CI must be checked against the final branch head before this coverage is marked CI-verified.
