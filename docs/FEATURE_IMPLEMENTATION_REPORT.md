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
| Restaurant no-show grace | COMPLETED | Partner no-show endpoint enforces the venue-specific grace measured from reservation start, with a conditional database state transition. Scheduled maintenance behaviour still requires alignment with the policy. |
| Customer cancellation cutoff | COMPLETED | Customer cancellation is rejected inside the configured cutoff; authorized partner cancellation remains available before the reservation start. |
| Event/hall pricing and deposit | COMPLETED | Event quote calculates hall rent/menu price and deposit; payment lifecycle remains attached to event `Booking`. |
| Restaurant table deposits and payment lifecycle | NOT IMPLEMENTED | Table reservations currently confirm immediately and do not create a payment or deposit obligation. Do not enable deposits until a table-specific payment/attempt/refund lifecycle is built and sandbox-tested. |
| Overnight restaurant opening hours | NOT IMPLEMENTED | Weekly and special hours currently model same-day intervals only. |
| Restaurant turnover/cleaning buffer | NOT IMPLEMENTED | Reservation conflict intervals currently use the requested start/end interval; no separate occupancy-until field or database exclusion interval for turnover exists. |
| Walk-in management | NOT IMPLEMENTED | No dedicated staff-created walk-in workflow and audit model is present. |
| Event and table policy UI separation | COMPLETED | Partner settings show event cancellation/refund policy separately from restaurant table policy; the customer table-booking form displays the restaurant cancellation cutoff and no-show grace. |

## Phase 3 implementation added

- Added Prisma `TableReservationPolicy` as a separate one-to-one venue policy model; it does not reuse the event `CancellationPolicy`.
- Added additive PostgreSQL migration `20261221160000_table_reservation_policy` with database constraints for duration, no-show grace and cancellation cutoff.
- Added partner-scoped `GET/PUT /api/v1/partner/venues/:venueId/table-reservation-policy` for restaurant-owned/staffed venues.
- Added a dedicated partner settings component under `/partner/policies`, separate from the event/hall cancellation policy editor.
- Added customer-facing disclosure and policy-driven duration choices to the table-booking form.
- Applied the policy default duration to table availability when `durationMinutes` is omitted.
- Enforced policy duration bounds on both availability and reservation creation.
- Applied the configured no-show grace from reservation start in the partner no-show endpoint.
- Applied the customer cancellation cutoff while preserving partner cancellation override.
- Added pure policy helpers and boundary unit tests in `tableReservationPolicy.ts` and `tableReservationPolicy.test.ts`.
- Added partner E2E coverage for policy read/write, invalid policy rejection and the settings page; expanded cancellation route tests for the customer cutoff.

## Remaining verification and release gates

- Run Prisma validation/generation, migration deployment against clean PostgreSQL, lint, typecheck, unit tests, database integration/concurrency tests, production build and all four CI workflows on the final Phase 3 application-code head.
- Add partner UI for table-specific policy and customer-facing disclosure of cancellation/no-show terms.
- Align scheduled no-show maintenance with the venue-specific grace policy.
- Design and test turnover buffer using a database-enforced occupancy interval, not only an availability UI calculation.
- Define overnight-hour semantics and timezone boundary tests before enabling overnight bookings.
- Build table-specific payment attempts, captured-payment reconciliation and refund linkage before enabling deposits.
- Validate all policy defaults with pilot restaurant operators; defaults are technical fallbacks, not legal terms.
- Live Stripe/Epoint/Twilio sandbox, staging, off-host restore, physical accessibility QA and supervised pilot remain external release gates.

**Release status:** Not production-ready; Phase 3 is in progress until the remaining domain policies, UI, tests and release gates are closed.
