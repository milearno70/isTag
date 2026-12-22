# IS-TAG supervised restaurant pilot plan

## Objective

Validate that a real restaurant team can manage availability, reservations, cancellations, deposits, waitlist offers and guest arrival using IS-TAG without disrupting its existing service operations.

This is a proposed controlled pilot, not evidence that a partner has agreed or that a pilot has run.

## Pilot cohort and duration

- Recruit 1–3 restaurants in Baku that explicitly agree to participate.
- Select one operationally simple venue first; expand only after the first venue's workflows are stable.
- Run a 2-week supervised pilot after staging gates pass. Extend to 4 weeks only if operational feedback requires it.
- Start with staff-assisted reservations and synthetic/test payments. Enable real customer payments only after merchant, legal, refund and support approvals.

## Entry requirements

- Signed pilot consent and named restaurant owner/manager contact.
- Confirmed opening hours, service periods, table inventory, capacity, booking lead time, turnover buffer and no-show grace policy.
- Approved deposit, cancellation, refund and commission policy.
- Staff training and role-scoped accounts.
- Dedicated support/incident contact and rollback procedure.
- Privacy notice and customer consent flows reviewed by qualified counsel.
- Staging provider tests and restore drill passed.

## Pilot scenarios

1. Restaurant onboarding and staff role assignment.
2. Availability creation and same-slot concurrent booking attempts.
3. Customer table reservation and confirmation.
4. Hall/event reservation as a separate reservation model.
5. Deposit checkout, successful webhook, failed payment and duplicate webhook.
6. Customer cancellation inside/outside policy window; refund request and final status.
7. Waitlist join, offer expiry, acceptance and cancellation race.
8. Partner-side reservation confirmation/cancellation.
9. QR check-in, duplicate scan and manual fallback.
10. SMS consent, opt-out, provider failure and operator queue handling.
11. Daily reconciliation of reservations, payments, refunds and provider transactions.
12. Restaurant staff feedback and support escalation.

## Metrics (collect; do not pre-fill)

- Reservation completion rate = completed reservations / reservation attempts.
- Availability conflict rate = rejected conflicting attempts / concurrent booking attempts.
- Payment success rate = successful deposits / initiated deposit checkouts.
- Refund reconciliation rate = refunds matching provider and local records / refunds issued.
- No-show rate, cancellation rate and waitlist conversion rate.
- Median time for staff to confirm/manage a reservation.
- SMS delivery latency and failure rate; duplicate-message incidents.
- Support tickets per 100 reservations.
- Staff and customer task-completion feedback.

Do not use vanity metrics or claim growth/traction from a small supervised cohort.

## Go/no-go thresholds

Before pilot launch: zero open critical security/data-integrity defects; all CI gates green; provider sandbox and restore evidence recorded; operator policies signed off.

During pilot: pause new bookings if any confirmed double booking, incorrect paid/refund state, unauthorized data exposure, or unreconciled financial discrepancy occurs. Resume only after root cause, corrective fix and regression test are reviewed.

At pilot close: proceed to a larger cohort only if all financial records reconcile, no unresolved critical/high defects remain, staff can complete core tasks, and the partner explicitly agrees to continue.

## Incident response

1. Pause affected booking/payment capability; do not delete or manually rewrite financial records.
2. Preserve redacted logs, request IDs, provider event IDs and database timestamps.
3. Notify the named technical and restaurant contacts.
4. Reconcile provider and database state before retrying a payment/refund.
5. Fix, test and deploy to staging; obtain partner approval before re-enabling.
6. Document incident, customer impact and prevention.

## Pilot report

Publish only measured results with sample size, time window, exclusions and partner permission. Separate test transactions from real transactions. No testimonials, logos, conversion rates or revenue claims without explicit permission and evidence.
