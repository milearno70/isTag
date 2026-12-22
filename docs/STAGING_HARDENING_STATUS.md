# IS-TAG — Customer readiness and release status

**Assessment date:** 2026-12-22  
**Current main:** `e41dbd3efce9619c69f4c43bb2ebdf523ce3b36d`  
**Latest hardening:** PR #19 merged; no open release-hardening PR.  
**Release decision:** CI-validated source; no live staging or production customer launch is claimed.

## Main-branch verification

PR #17, PR #18 and PR #19 were merged into `main`; the latest merge commit is `e41dbd3efce9619c69f4c43bb2ebdf523ce3b36d`. All four main-branch workflows completed successfully on that exact commit:

| Workflow | Run | Result |
|---|---:|---|
| Database integration, tests and production build | [51021423855](https://github.com/milearno70/isTag/actions/runs/51021423855) | Success |
| Production configuration validation and Docker image builds | [51021423834](https://github.com/milearno70/isTag/actions/runs/51021423834) | Success |
| Restaurant Platform Validation | [51021423842](https://github.com/milearno70/isTag/actions/runs/51021423842) | Success |
| Customer, partner and admin Playwright E2E | [51021423889](https://github.com/milearno70/isTag/actions/runs/51021423889) | Success |

The CI suites cover disposable test infrastructure. They do not prove a live provider transaction, SMS delivery to Azerbaijan, public deployment, production backup recovery or restaurant pilot.

## Customer-readiness hardening merged in PR #18

PR #18 (`feature/customer-ready-release-2026-12`) is merged into `main` and its CI passed before and after merge. It addressed these configuration gaps:

- OTP verification and outbound transactional SMS delivery are separate capabilities.
- Twilio Verify sends authentication OTPs; it is not an arbitrary booking-notification sender.
- `SMS_NOTIFICATION_PROVIDER` now explicitly selects the outbound notification channel (`twilio` or authenticated HTTPS webhook).
- The notification worker does not claim outbox rows until a valid outbound provider is configured.
- `/api/ready` returns 503 until outbound transactional SMS delivery is configured, in addition to database, Redis, payment, OTP, HTTPS origin and cron checks.
- Signed Epoint callback declines now mark their matching payment attempt `FAILED`; successful callbacks mark it `VERIFIED`. The authenticated return-verification path also records declined attempts instead of leaving them `PENDING`.
- Unit and PostgreSQL worker tests now distinguish OTP verification from notification delivery; webhook route tests cover Epoint attempt-state reconciliation.
- Production environment and operations documentation now state the separate configuration and fail-closed backup behaviour.

## Azerbaijan SMS sender hardening merged in PR #19

PR #19 (`feature/az-sms-sender-readiness-2026-12`) is merged into `main`. It adds explicit `TWILIO_SENDER_ID` support (with legacy `TWILIO_FROM_NUMBER` fallback) for alphanumeric sender IDs, tests both OTP and transactional notification dispatch, and documents Azerbaijan-specific sender, geo-permission, two-way SMS and published cost checks. All four workflows passed on the latest main merge commit.

## Implemented product surface

The repository includes customer discovery and venue profiles, event/hall reservations, restaurant table availability and reservations, customer booking management, partner restaurant setup and reservation inbox, admin workflows, payment adapters, OTP authentication, reviews, favorites, waitlist, loyalty points, in-app notifications, optional SMS outbox, and operational maintenance.

A feature existing in code is not evidence that its live provider, business policy or user experience has been accepted by a real operator.

## Known product and operational limitations

- Epoint refund execution remains manual; a stored refund request must not be represented as a completed refund.
- Restaurant table reservations are confirmed without deposits; do not advertise deposit collection until a separate hold/payment/expiry flow is implemented and tested.
- SMS delivery is at-least-once. Twilio's basic Messages API does not guarantee exactly-once delivery; operators must monitor retries and DEAD rows.
- Email delivery is not enabled because verified email identity and consent are not implemented.
- Some catalogue ratings are demonstration data and must remain clearly labelled until replaced with verified customer reviews.
- Legal/privacy and cancellation terms remain drafts until the operating entity and qualified local reviewer approve them.
- Automated role-based E2E coverage does not replace penetration testing, complete IDOR review, accessibility testing or device/browser acceptance.

## External release gates

| Gate | Required evidence before real customers |
|---|---|
| Staging infrastructure | Owner-provided VPS, domain, DNS/Cloudflare, TLS certificate, restricted firewall and a successful staging deployment. |
| Readiness and monitoring | `/api/health` and `/api/ready` return 200 on the staging origin; alerting, logs, incident contacts and scheduled maintenance are verified. |
| SMS OTP and notifications | Provider account and protected credentials; successful OTP send/verify and transactional notification delivery to authorized Azerbaijan test SIMs; enable destination geo-permissions, confirm alphanumeric sender ID behaviour per carrier, verify app-based opt-out, and test retry/dead-letter checks. |
| Payments | Epoint merchant sandbox credentials and callback configuration; test success, decline, invalid signature, duplicate callback, amount/currency mismatch and status reconciliation. |
| Refunds | Merchant-confirmed Epoint refund procedure, manual operator controls and reconciliation evidence; Stripe refund status reconciliation if Stripe is selected. |
| Backup and recovery | Age-encrypted backup copied to a separate off-host account; offline recovery identity; restore on an isolated host/database; integrity and application smoke tests; measured RPO/RTO. |
| Security | Full route-by-route tenant/IDOR review, independent penetration test, secret/log/PII review and remediation of all critical/high findings. |
| Legal and privacy | Correct legal operator identity/contact details, approved privacy/cancellation/refund terms and qualified Azerbaijani legal review. |
| Accessibility and devices | Keyboard and screen-reader review, WCAG 2.2 AA assessment, and physical iOS/Android plus Safari/Firefox testing. |
| Restaurant pilot | At least one consenting restaurant and named operator; supervised booking, check-in, cancellation, no-show, payment/refund and support scenarios; written acceptance and feedback. |

## Release policy

- **Repository / CI:** validated on the main merge commit above.
- **Staging:** not verified; no staging origin or deployment credentials were provided.
- **Production:** not ready for real customer funds or public customer onboarding until all external gates are evidenced and signed off.
- **Pilot:** not run.

Do not place real customer funds, customer PII or live restaurant operations on the platform until the staging, payment, SMS, recovery, legal and security gates are closed. No production credentials, live transactions, production data or infrastructure changes were used for the repository-only work.
