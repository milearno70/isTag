# IS-TAG — investor product brief

## Product

IS-TAG is a restaurant and venue discovery and reservation platform focused on Azerbaijan. It brings customer discovery, table reservations, event/hall booking, waitlist handling and venue operations into one workflow.

**Positioning:** a local reservation and venue-operations layer, not simply a restaurant directory.

## Problem hypothesis

Customers often need to compare venues, understand availability and coordinate a reservation through fragmented channels. Restaurants need a reliable way to manage table inventory, booking changes, deposits, guest arrival and customer communication.

These are product hypotheses to validate with restaurant operators and customers; they are not market-research findings.

## Product workflow

**Customer:** discover and compare venues → inspect venue/menu details → choose a table or event/hall reservation flow → reserve → pay a deposit where required → manage/cancel reservation → join waitlist when unavailable → check in.

**Restaurant partner:** configure venue and policies → manage tables/availability → review reservations → handle guest arrival with QR/manual fallback → view operational analytics.

**Platform operations:** administer users/venues, review payment/refund records, monitor notification delivery and audit sensitive actions.

## Differentiation hypotheses

- Separate table reservations from event/hall bookings instead of forcing both into one generic model.
- PostgreSQL-backed availability and concurrency controls to reduce double-booking risk.
- Waitlist offers with expiring holds and controlled promotion.
- Partner workflows for daily operations, not just consumer discovery.
- AZN-oriented payment and local-market workflows.

These are implementation differentiators, not yet proven market advantages. Competitor research, pricing validation and partner interviews are required before making market-leadership claims.

## Technical foundation

The current PR branch contains a Next.js application, PostgreSQL/Prisma persistence, Redis-backed operational configuration, payment gateway adapters, notification outbox/worker, role-oriented customer/partner/admin interfaces, and automated unit, database integration and Playwright tests.

Latest recorded PR head: `1a6c77cd66375bcd7b1cc63f64c9b3023b093ce0`. The four GitHub Actions workflows for that commit passed. The work remains in Draft PR #13 and is not merged to main.

## Commercial model to validate

Potential revenue models include a per-booking fee, a percentage commission on confirmed deposits, or a monthly SaaS fee for restaurant operations. No pricing or commission rate should be represented as approved until validated with operators and reconciled in the product configuration.

## Current evidence vs. unknowns

**Verified in repository/CI:** core application code, automated tests on disposable CI infrastructure, reservation and waitlist concurrency regression coverage, payment adapter unit coverage, notification worker tests, production configuration checks.

**Not yet verified:** live payment/SMS provider sandbox results, production-like staging deployment, off-host backup restore, full WCAG/device audit, signed restaurant pilot, revenue, retention, conversion, customer demand, unit economics or market size.

## 90-day validation sequence

1. Close provider sandbox and staging/recovery gates.
2. Complete accessibility and mobile-device QA.
3. Recruit and onboard 1–3 pilot restaurants.
4. Run a supervised pilot and reconcile every payment/refund.
5. Measure task completion, booking conversion, no-show, support load and partner willingness to pay.
6. Revise product and pricing using observed evidence; then prepare a larger launch decision.

## Investor presentation guardrails

Do not claim active users, signed restaurants, GMV, revenue, retention, conversion, partnerships, regulatory compliance or production readiness unless independently evidenced and approved for disclosure. Present pilot targets as targets, not results.
