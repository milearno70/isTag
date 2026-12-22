# IS-TAG Feature Implementation Report

**Branch:** `audit/product-transformation-2026-12`  
**Scope:** Phase 1 audit, Phase 2 payment/security integrity, Phase 3 reservation-domain separation.  
**Evidence rule:** A feature is marked complete only where the repository contains the implementation and automated evidence. Live provider, production and operator validation are not inferred from source code or CI.

## Reservation domain separation

| Capability | Status | Evidence / limitation |
|---|---|---|
| Separate event/hall reservation aggregate | COMPLETED | `Booking` references `Hall`, event date, `BookingSlot`, guest count, menu-derived price, deposit and event lifecycle. |
| Separate restaurant table reservation aggregate | COMPLETED | `TableReservation` references `RestaurantTable`, start/end timestamps, party size, table lifecycle, QR check-in and waitlist. |
| Separate event cancellation/refund policy | COMPLETED | `CancellationPolicy` is used by the event/hall booking cancellation path; refunds are linked to event `Payment` records. |
| Separate restaurant table policy aggregate | COMPLETED | Added `TableReservationPolicy` with duration bounds/default, no-show grace and customer cancellation cutoff. Partner GET/PUT API and dedicated partner settings UI are implemented. Operational approval of defaults remains a release gate. |
| Restaurant duration enforcement | COMPLETED | Availability defaults to the venue's configured duration; availability and creation enforce the same configured minimum/maximum and 30-minute increments. |
| Restaurant no-show grace | COMPLETED | Partner no-show endpoint and scheduled maintenance enforce the venue-specific grace measured from reservation start, with conditional database state transitions. |
| Customer cancellation cutoff | COMPLETED | Customer cancellation is rejected inside the configured cutoff; authorized partner cancellation remains available before the reservation start. |
| Event/hall pricing and deposit | COMPLETED | Event quote calculates hall rent/menu price and deposit; payment lifecycle remains attached to event `Booking`. |
| Restaurant table deposits and payment lifecycle | NOT IMPLEMENTED | Table reservations currently confirm immediately and do not create a payment or deposit obligation. Do not enable deposits until a table-specific payment/attempt/refund lifecycle is built and sandbox-tested. |
| Overnight restaurant opening hours and timezone | COMPLETED | Added venue IANA timezone with an additive migration; weekly and special hours accept overnight close times; availability includes prior-day after-midnight slots; booking and waitlist validation use venue-local time and current-day special-hour overrides. Unit tests cover midnight, timezone conversion and DST gaps/folds. All four CI workflows passed on commit `46f04eb50b0a574541490e159828f447f6d0a99f`. |
| Restaurant turnover/cleaning buffer | COMPLETED | Added venue-specific buffer policy, a trigger-maintained `blocked_until` boundary and a PostgreSQL exclusion constraint over the extended interval. Availability and creation use the same interval semantics; SQL integrity and concurrency regression tests passed. |
| Staff walk-in registration | COMPLETED | Added owner/staff-authorized partner workflow, optional guest identity without a fabricated customer account, best-fit table allocation with database overlap protection, idempotency and a persistent actor/status audit event. Partner dashboard and E2E journey included. |
| Event and table policy UI separation | COMPLETED | Partner settings show event cancellation/refund policy separately from restaurant table policy; the customer table-booking form displays the restaurant cancellation cutoff and no-show grace. |

## Phase 3 implementation added

- Added Prisma `TableReservationPolicy` as a separate one-to-one venue policy model; it does not reuse the event `CancellationPolicy`.
- Added additive PostgreSQL migration `20261221160000_table_reservation_policy` with database constraints for duration, no-show grace and cancellation cutoff.
- Added partner-scoped `GET/PUT /api/v1/partner/venues/:venueId/table-reservation-policy` for restaurant-owned/staffed venues.
- Added a dedicated partner settings component under `/partner/policies`, separate from the event/hall cancellation policy editor.
- Added customer-facing disclosure and policy-driven duration choices to the table-booking form.
- Applied the policy default duration to table availability when `durationMinutes` is omitted.
- Enforced policy duration bounds on both availability and reservation creation.
- Applied the configured no-show grace from reservation start in both the partner no-show endpoint and scheduled maintenance.
- Applied the customer cancellation cutoff while preserving partner cancellation override.
- Added pure policy helpers and boundary unit tests in `tableReservationPolicy.ts` and `tableReservationPolicy.test.ts`.
- Added a venue-specific turnover buffer. PostgreSQL maintains `table_reservations.blocked_until` through a trigger and enforces the extended interval with the exclusion constraint; availability and booking allocation account for both existing and candidate buffers.
- Added partner E2E coverage for policy read/write, invalid policy rejection and the settings page; expanded cancellation route tests for the customer cutoff.

## Remaining verification and release gates

- Prisma validation/generation, migration deployment against clean PostgreSQL, lint, typecheck, unit tests, database integration/concurrency tests, production build and all four CI workflows passed on Phase 3 head `9630ebfdcfc0aaf92934670a06a00c856dae51e3`.
- Add partner UI for table-specific policy and customer-facing disclosure of cancellation/no-show terms.
- Obtain supervised pilot validation of venue timezone and overnight-hour configuration; no production migration or live pilot is claimed.
- Build a separate table-reservation payment/deposit/refund lifecycle before enabling table deposits.
- Add walk-in management and operator audit workflow.
- Build table-specific payment attempts, captured-payment reconciliation and refund linkage before enabling deposits.
- Validate all policy defaults with pilot restaurant operators; defaults are technical fallbacks, not legal terms.
- Live Stripe/Epoint/Twilio sandbox, staging, off-host restore, physical accessibility QA and supervised pilot remain external release gates.

## Phase 3 CI verification

All four workflows passed on the same Phase 3 head:

- [Database integration checks](https://github.com/milearno70/isTag/actions/runs/50854426711)
- [Restaurant Platform Validation](https://github.com/milearno70/isTag/actions/runs/50854426995)
- [Production configuration validation](https://github.com/milearno70/isTag/actions/runs/50854426695)
- [Playwright E2E](https://github.com/milearno70/isTag/actions/runs/50854426826)

The database workflow applied both new migrations, passed SQL integrity and concurrency tests, lint, typecheck, unit tests, production build and PostgreSQL integration. Playwright passed customer, partner and admin browser tests, including the new partner table-policy management test.

**Release status:** Not production-ready; Phase 3 remains in progress because overnight hours, a separate table-reservation payment/deposit/refund lifecycle and walk-in management are still unimplemented, and external provider/staging/pilot gates remain open.


## Overnight hours and timezone — completed (2026-12-21)

- Added Prisma `Venue.timeZone` and migration `20261221220000_venue_time_zone` with a backward-compatible `Asia/Baku` default.
- Added IANA timezone conversion, DST gap rejection and deterministic earlier-instant handling for ambiguous fall-back times.
- Weekly and special opening-hours APIs accept overnight intervals (close earlier than open means next local day; equal times are rejected) and the partner weekly-hours API accepts a validated timezone.
- Availability offers the after-midnight tail from the previous day's overnight schedule. A current-day special-hours override takes precedence. Reservation and waitlist creation use the same venue-local boundaries.
- Unit tests cover overnight boundaries, Baku conversion, DST spring/fall behavior and calendar arithmetic. Final CI: database integration 50860359520, platform validation 50860360397, Playwright E2E 50860359695, production configuration 50860359553 — all passed.
- Rollback leaves the additive timezone column in place; dropping it after partners configure zones would lose configuration and is not an automatic rollback step.


## Staff walk-in registration — completed (2026-12-21)

- Added additive migration `20261221230000_walk_in_reservations`: `table_reservations.user_id` becomes nullable; new `customer_name`, `customer_phone`, `created_by_user_id` and `source` fields; new `table_reservation_audits` table with actor, action, status transition and timestamp.
- Added partner endpoint `POST /api/v1/partner/venues/:venueId/walk-ins`. It requires an authenticated partner plus a database `VENUE_ADMIN` or `VENUE_STAFF` role, verifies venue ownership/staff association and APPROVED restaurant status, checks current venue-local opening hours, applies duration policy and turnover buffer, allocates the best-fit available table, creates a `SEATED` walk-in and audit event atomically.
- Requires an idempotency key; retries replay the original record. PostgreSQL exclusion constraints remain authoritative for concurrent allocation. Customer account records are not fabricated. Phone is optional and no SMS is sent.
- Partner reservation dashboard includes venue selection and a walk-in form. Partner list renders either registered customer or walk-in guest identity.
- Customer-only no-show/cancellation notifications and loyalty maintenance skip walk-in records safely.
- Tests: PostgreSQL integration verifies a reservation with `user_id = NULL`, `source = WALK_IN`, actor attribution and audit event. Playwright verifies partner registration and list visibility. All four CI workflows passed on commit `b9f5a81317a311a4b3f8cd8ea3dfba9f2517b405`: Database 50862872323, Platform 50862872379, Playwright 50862872328, Production config 50862872313.
- Rollback: retain guest identity/source/audit data and nullable `user_id`. Restoring NOT NULL requires a consent-aware customer-account migration for every walk-in; do not delete walk-in rows or audit history as a rollback shortcut.


## P1 — customer and partner reservation modification (2026-12-21)

**Status: COMPLETED on Draft PR #13 branch.** Added customer and partner PATCH endpoints and corresponding UI edit forms. Customer identity and venue ownership/staff association are checked on the backend. The service locks the reservation row, revalidates its state, interprets requested local times using the venue IANA timezone, supports overnight opening intervals, enforces duration and turnover policies, reallocates a best-fit table and relies on the existing PostgreSQL exclusion constraint for cross-reservation races. Successful changes write before/after actor-attributed audit data and an in-app customer notification atomically.

No schema migration was required; the existing reservation audit table is reused. Code rollback does not require database rollback and must not remove audit history. Evidence: `modifyTableReservation.ts`, customer and partner PATCH routes, `MyTableReservations.tsx`, `PartnerTableReservations.tsx`, six service tests, customer/partner Playwright journeys. All four workflows passed on commit `e10bdb72913014820d86b192eda8f7861a265e85`: Database 50877719892, Platform 50877719809, Production configuration 50877719907, Playwright 50877720009 (25 passed).


## P1 — partner seating, completion and verified visit gate (2026-12-21)

**Status: COMPLETED on Draft PR #13 branch.** Added partner-only status actions for `CONFIRMED -> SEATED` and `SEATED -> COMPLETED`, with venue owner/staff authorization, row lock, serializable transaction and actor-attributed audit event. QR check-in now records the same actor/status transition in the audit log while preserving one-time token consumption. Partner dashboard includes manual seating and completion controls.

Customer reservations are immediately `CONFIRMED`, so a separate confirm/reject workflow is not part of the current business model. The review path no longer automatically completes past confirmed table reservations; verified table reviews require the partner to complete a seated visit. No migration was needed. Five focused service tests and 25 Playwright tests passed. All four workflows passed on `5154e6536d6304318875cefc7673d63770b3d031`: Database 50879557625, Platform 50879557517, Production config 50879557422, Playwright 50879557514.


## P1 — internal staff reservation notes (2026-12-21)

**Status: IMPLEMENTED on Draft PR #13 branch; final production-configuration CI run pending.** Added additive migration `20261221250000_table_reservation_internal_notes` and append-only `TableReservationInternalNote` model. Partner-only GET/POST endpoints authorize database owner/staff association with the reservation venue. Note creation is row-locked and serializable; it writes the note and an audit event containing the note ID (never the note body). Note text is limited to 2,000 characters and list response is capped at 100 newest notes.

Partner reservation cards expose a private note panel. Customer reservation responses do not select notes; E2E verifies no note content/field is exposed to customers and cross-venue partner access returns 403. Four service tests passed and Playwright E2E had 25 passing tests. Database and Platform workflows passed; Production configuration validation was pending at the time of this documentation update. Rollback must preserve note rows and audit history; no data rewrite or destructive migration was performed.


## Reservation history and calendar — 2026-12-21

Implemented bounded keyset pagination for customer and partner restaurant reservation history. Both APIs retain the existing `items` response field and expose an opaque next cursor, `hasMore`, and page size. Cursor ordering uses reservation date, start instant and reservation ID as a deterministic tie-breaker. Customer filters cover date, start-time range, status and party size; partner filters additionally scope venue selection to owned/assigned restaurants. Invalid cursor, page size, party size, date/time ranges and cross-tenant venue filters are rejected.

Customer and partner reservation screens group results by the stored venue reservation date, expose filters and load additional pages without unbounded reads. Added composite cursor indexes and unit/Playwright regression coverage for cursor boundaries, filtering and tenant scoping. Migration: `20261221270000_reservation_history_pagination`.

Implementation is on the Draft PR branch. All four CI workflows passed on commit `9bd3277fa11779ea9efd13c9afc516eba6decdc0`: Database integration `50883543072`, Restaurant Platform Validation `50883543052`, Playwright E2E `50883543235`, and Production configuration `50883543246`. The unit/route suite passed 145 tests and Playwright passed 25 browser tests. No production migration or live restaurant pilot was performed.


## P1-012 — venue verification and profile completeness (2026-12-21)

Implemented actor-attributed venue verification audit records with a row-locked status transition and audit insertion in one transaction. Database triggers block UPDATE, DELETE and TRUNCATE; foreign keys retain venue and reviewer identity. Admin-only history API and dashboard display include reviewer, status transition, timestamp and reason. Mock mode persists equivalent local audit history. Admin venue list now shows a seven-field profile completeness score and missing fields. The score is explicitly a content checklist, not legal verification.

Migration: `20261221280000_venue_verification_audits`. PostgreSQL integration tests verify decision history and append-only behavior; Playwright covers admin audit access, profile completeness and anonymous denial. All four CI workflows passed on commit `65d311db9540b62580bf2af76e953016079777d8`: Database `50886009915`, Platform `50886009879`, Production `50886009829`, Playwright `50886009978` (25 browser tests); 149 unit/route tests passed.

Photo moderation remains unimplemented: changed cover images are not yet pending review or hidden from public catalog APIs. This is the next P1-012 task.


## P1-012 — cover image moderation

**Implemented on Draft PR #13; final CI pending.** Partner profile changes now store replacement images separately from the published `cover_url`. The existing approved cover remains visible while a new candidate is pending. Admin approval promotes the candidate; rejection clears only the candidate and retains the previous approved image. Partner submission/removal and admin decisions are recorded in append-only actor-attributed media audit events. Partner UI distinguishes published and pending images; the admin UI reviews the candidate. Public catalog/discovery responses return only the approved `cover_url` and never include the pending candidate. Added migration `20261221300000_venue_cover_image_pending_candidate` and expanded the Playwright flow to cover pending, approval, rejection, preservation of the previous approved image, and audit events. Final CI must pass before this item is closed.


## P1-012 — cover image moderation (2026-12-22)

**Status: COMPLETED on Draft PR #13; all four CI workflows passed.** Added additive `cover_image_pending_url` while retaining `cover_url` as the currently published approved image. New partner submissions enter PENDING without hiding the existing approved cover. Admin approval atomically promotes the candidate; rejection clears only the candidate and retains the old approved cover. Partner submissions/removals and admin decisions are actor-attributed, append-only media audit events. Partner profile and admin review UI distinguish the candidate from the published image. Public catalog and discovery endpoints return only the approved `cover_url`; the pending candidate is confined to authorized partner/admin surfaces. Migration: `20261221300000_venue_cover_image_pending_candidate`.

Regression coverage verifies pending, approval, rejection, public-image preservation and audit history. All four workflows passed on final head `02fb9ed3839ebc94739533c093f22743938e91cd`: Database `50985966234`, Platform `50985966313`, Production configuration `50985966242`, Playwright `50985966268` (26 browser tests passed). No production migration or pilot was performed.


## P1-008 — partner operational analytics (2026-12-22)

**Status: PARTIALLY IMPLEMENTED; source-backed metrics and PostgreSQL tests verified.** The partner analytics endpoint reports reservation status counts; cancellation/no-show rates using all confirmed-or-later table reservations as the denominator; identified repeat customers; peak reservation start hour in each venue's local IANA time zone; current waitlist status counts; event bookings; successful gross paid amounts; and review metrics. `HELD` and `EXPIRED` payment holds are excluded from the cancellation/no-show denominator. Repeat customers are identified accounts with at least two completed table reservations in the selected period; anonymous walk-ins are excluded. Waitlist figures remain current status counts, not conversion. Gross paid amounts are gross, not net venue revenue.

PostgreSQL-backed tests verify known status counts/rates, repeat-customer calculations, waitlist status counts, venue-local peak hour and inclusive date filtering. Additional coverage verifies Asia/Baku versus UTC hour conversion. Unit tests cover metric denominators, zero-denominator behavior, repeat-customer qualification and deterministic peak-hour tie-breaking. CI on `de5cab9d64e13bb08915139cd3a4758a990abe28`: Database `50989942547`, Platform `50989942539`, Production `50989942468`, Playwright `50989942462`; 146 unit tests, 17 PostgreSQL integration tests and 26 browser tests passed.

Not implemented: table utilization (no validated available-table-minute denominator across weekly hours, special closures, overnight intervals and active inventory); discovery conversion (no persisted impression/click funnel); waitlist conversion (no persisted offer/acceptance transition history). No schema migration, production deployment or pilot was performed.
