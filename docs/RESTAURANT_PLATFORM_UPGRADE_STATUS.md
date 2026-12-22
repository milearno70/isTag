# IS-TAG — Restaurant Platform Upgrade Status

**Current release status:** The historical restaurant-platform implementation has since been merged into `main`; the original branch and draft PR references below are historical implementation context, not current Git status.  
**Current main verification:** `e41dbd3efce9619c69f4c43bb2ebdf523ce3b36d`; see [current customer readiness and release status](STAGING_HARDENING_STATUS.md).  
**Deployment status:** No live staging or production deployment is verified.

This document preserves the feature implementation ledger and its known limitations. A route or Prisma model existing in the repository does not by itself prove production readiness. For current CI evidence and the external customer-launch gates, use `docs/STAGING_HARDENING_STATUS.md`.

## P0 — Core correctness and safety

### 1. PostgreSQL persistence

**Implemented in this branch**
- New table-booking, discovery, notification, waitlist, loyalty, QR and cancellation-policy models are represented in Prisma.
- Additive migrations are included:
  - `20261217221000_restaurant_booking_engagement`
  - `20261217222000_restaurant_discovery_profiles`
  - `20261217223000_verified_table_reviews`
  - `20261217224000_loyalty_visit_link`
  - `20261217225000_cancellation_policy`
- New endpoints explicitly require PostgreSQL persistence and return `503` if it is disabled; they do not silently write to mock storage.

**Verification completed on feature-branch commit `7b8aa4a`**
- Prisma schema validation and Client generation passed.
- All five migrations deployed successfully to a clean PostgreSQL 16 CI service.
- SQL integrity regression suite passed.
- Database seed passed.
- Lint, TypeScript, unit tests, PostgreSQL integration/concurrency tests and production build passed in GitHub Actions run #57.

**Still required**
- The representative core route audit confirms explicit Prisma persistence gates/repository paths for venue catalogue/detail/menu, event reservations, payment checkout/completion/webhook/return verification, OTP verification/session lookup, partner venue/orders and admin applications/venues/payments/refunds. These routes retain mock-store branches for local demo mode; production must keep `PRISMA_PERSISTENCE=true`.
- OTP request and logout are Redis/provider/session operations and do not perform direct database writes.
- Complete a leaf-route-by-leaf-route audit of all remaining admin/partner/maintenance endpoints and verify production mode fails closed.
- Verify production data migration and backup/restore behaviour.
- Live payment/SMS provider flows and browser E2E are separate release gates.

### 2. Real-time restaurant table booking

**Implemented**
- Restaurant tables with minimum/maximum capacity and active state.
- Weekly opening hours and date-specific opening-hour overrides.
- Time-slot availability endpoint: `GET /api/v1/venues/:venueId/table-availability`.
- Customer booking endpoint: `GET/POST /api/v1/table-reservations`.
- Database exclusion constraint prevents overlapping active reservations for the same table, including concurrent requests.
- Idempotency keys are required for booking creation.
- Partner APIs/UI manage tables and weekly opening hours at `/partner/restaurant-setup`.
- Partner reservation inbox at `/partner/table-reservations` supports listing, cancellation, no-show and manual QR-token check-in.
- Partner profile editor at `/partner/profile` updates restaurant details and search metadata.
- Customer pages: `/venues/:venueId/table-booking`, `/table-reservations` and `/waitlist`; live available-slot selection, booking management, waitlist offer acceptance and one-time token display.

**Limitations**
- Opening hours currently support same-day hours only; overnight opening intervals are not supported.
- Special-date overrides have an API but do not yet have a dedicated partner UI.
- Table bookings are confirmed immediately and do not currently collect a deposit.
- Availability is rechecked during creation; the database exclusion constraint is the final concurrency guard.

### 3. Booking cancellation and refunds

**Implemented**
- Per-venue cancellation policy model and partner settings page: `/partner/policies`.
- Policy fields: free-cancellation days, refund percentage before/after deadline, and no-show refund percentage.
- Event-booking cancellation calculates the configured refund percentage against successfully paid amounts, avoids over-refunding, creates idempotent refund requests and attempts Stripe processing.
- Epoint refunds remain manual because the provider transaction data/adapter does not support automatic refunds in the current integration.

**Default policy when a venue has not configured one**
- 7 or more days before event: 100% of successfully paid amount.
- Fewer than 7 days before event: 0%.
- This is a provisional product default, not a legal or contractual recommendation. Venue owners must configure and publish their own terms.

**Still required**
- Confirm the default policy with the project owner and legal/business requirements.
- No-show refund percentage is stored but not yet applied by an event no-show workflow.
- Table reservations currently have no deposit/payment flow; their cancellation therefore does not initiate a payment refund.
- Add a customer-facing policy disclosure and test edge cases around event-date/timezone boundaries.

### 4. Security and tests

**Implemented**
- New partner routes scope access to the authenticated user's owned/staffed restaurant.
- QR check-in tokens are random, stored as SHA-256 hashes and single-use.
- AI assistant endpoint is authenticated and Redis rate-limited.
- SQL integrity tests cover table overlap, table capacity, completed-visit review rules and favorite uniqueness.
- PostgreSQL concurrency test covers simultaneous overlapping table reservations.

**Still required**
- Run lint, TypeScript, unit tests, SQL integrity tests and PostgreSQL concurrency tests on this branch.
- Add browser E2E tests for customer booking, cancellation, waitlist offer/acceptance, partner check-in, payment/refund and admin verification.
- Add broader authorization tests for every new partner/admin route.
- Run dependency/security scanning and review logs for PII/secrets.

## P1 — Product differentiation

### 5. Smart search and filters
Implemented `GET /api/v1/discover` and `/restaurants` page with text, district, cuisine tags, features, rating, price-level and sort filters. Discovery metadata is stored on venues and indexed. Search quality still needs seeded metadata, real data checks and browser testing.

### 6. Restaurant profiles and verified reviews
- Venue profile schema now includes phone, website, cuisine tags, features, price level and verification metadata.
- Partner profile GET/PATCH API and editor page are available at `/partner/profile` and `/api/v1/partner/venues/:venueId/profile`.
- Admin venue approval now sets `isVerified` and `verifiedAt`.
- Reviews can reference either a completed event booking or a completed table visit. A database trigger enforces ownership and completion; the UI labels verified visits.

Still required: a partner-facing profile editor UI, profile completeness checks, photo moderation and audit logging for verification decisions.

### 7. Partner analytics
Implemented partner-scoped analytics API and page at `/partner/analytics`. It reports event bookings, table reservations, successful gross payments, rating and review counts. Validate all date filters and financial totals against production-like fixtures before relying on the reports for accounting.

### 8. Notifications and waitlist
- Persistent notification inbox and read state.
- Waitlist join/list endpoints.
- When a table is cancelled, the oldest compatible waitlist entry can receive a 10-minute hold and notification.
- Waitlist offer acceptance confirms the held table and issues a QR token.
- Maintenance expires holds/offers and records no-shows.

Still required: delivery channels (email/SMS/push), retries/dead-letter handling, partner notification preferences and browser E2E tests of concurrent offers.

## P2 — Retention and convenience

### 9. Favorites and comparison
Favorites are persisted in PostgreSQL and synchronized from the profile UI for signed-in users. Comparison remains a client-side selection feature; cross-device comparison persistence is not implemented.

### 10. Loyalty and rewards
- Loyalty account and transaction history.
- Configurable `LOYALTY_POINTS_PER_VISIT` (default 10) credited once after a table visit is marked completed.
- Idempotency link prevents duplicate visit rewards.

Redemption catalogue, reward claims, discount application and reversal on refunds are not implemented. The profile UI explicitly shows redemption as disabled.

### 11. AI assistant
Implemented authenticated `POST /api/v1/assistant` and `/assistant` UI. It uses approved restaurant data as grounding context and an OpenAI-compatible Chat Completions provider. Configure `AI_API_KEY`, `AI_CHAT_COMPLETIONS_URL` and `AI_MODEL`; without credentials the endpoint returns a configuration error. The assistant must not claim live availability or invent prices/hours.

### 12. QR check-in and QR menu
- Table reservations issue random one-time QR tokens; only SHA-256 hashes are stored.
- Partner check-in endpoint validates the token and marks the reservation as seated.
- A token can be reissued before check-in.
- Public menu page exists at `/venues/:venueId/menu`; partner setup exposes a copyable menu URL for external QR generation.

Still required: QR image rendering in the customer UI, camera/scanner UI for partner staff, QR menu image generation/download and a dedicated QR-menu management experience. At present the booking UI shows a one-time token, not a rendered QR image.

## New API surface

- `GET/POST /api/v1/table-reservations`
- `POST /api/v1/table-reservations/:reservationId/cancel`
- `POST /api/v1/table-reservations/:reservationId/no-show`
- `POST /api/v1/table-reservations/:reservationId/qr-token`
- `GET /api/v1/venues/:venueId/table-availability`
- `GET/POST /api/v1/favorites`, `DELETE /api/v1/favorites`
- `GET/PATCH /api/v1/notifications`
- `GET/POST /api/v1/waitlist`
- `POST /api/v1/waitlist/:waitlistId/accept`
- `GET /api/v1/loyalty`
- `GET /api/v1/discover`
- `POST /api/v1/assistant`
- `GET /api/v1/partner/analytics`
- `GET/PUT /api/v1/partner/venues/:venueId/cancellation-policy`
- `GET/POST /api/v1/partner/venues/:venueId/tables`
- `PATCH/DELETE /api/v1/partner/venues/:venueId/tables/:tableId`
- `GET/PUT /api/v1/partner/venues/:venueId/opening-hours`
- `GET/PUT/DELETE /api/v1/partner/venues/:venueId/special-hours`
- `GET /api/v1/partner/table-reservations`
- `POST /api/v1/partner/table-reservations/:reservationId/cancel`
- `GET /api/v1/table-reservations`
- `PATCH /api/v1/partner/venues/:venueId/profile`
- `POST /api/v1/qr/check-in`

## CI workflow

A branch-specific workflow is available at `.github/workflows/restaurant-platform-validation.yml`. It provisions PostgreSQL 16 and Redis 7, then runs Prisma validation/generation/migrations, SQL integrity regression, seed, lint, typecheck, unit tests, DB tests and production build. Run #62 completed successfully for feature-branch commit `98e475f`.

## Required release gates

1. Prisma validation, all five migrations, SQL integrity, seed, lint, typecheck, unit tests, DB concurrency/integration tests and production build passed on feature-branch commit `98e475f`.
2. Add and run browser E2E on customer, partner and admin roles.
4. Verify Stripe and Epoint sandbox flows; test partial refunds and provider webhook replays.
5. Verify SMS/OTP, Redis rate limiting, scheduled maintenance and backup/restore.
6. Review the provisional cancellation policy with the product owner.
7. Only then approve and merge the draft PR; deploy separately after environment/secrets review.


### Partner analytics — operational metrics (2026-12-22)

The partner analytics page and `GET /api/v1/partner/analytics` now expose cancellation/no-show rates with a confirmed-or-later denominator, identified repeat completed customers, and peak table-reservation start hour in the venue's local IANA time zone. Existing event-booking, review, current waitlist-status and successful gross-paid metrics remain. Waitlist counts are not represented as conversion. Gross paid is pre-commission and not net venue revenue.

The cancellation/no-show denominator includes `CONFIRMED`, `SEATED`, `COMPLETED`, `CANCELLED` and `NO_SHOW`; it excludes `HELD` and `EXPIRED`. Repeat customers are identified user accounts with at least two completed table reservations in the selected period; anonymous walk-ins are excluded. Peak hour uses reservation start time converted to the venue's configured time zone.

Table utilization, discovery conversion and waitlist conversion remain unavailable pending a validated operating-capacity denominator or persisted funnel/offer transition events. CI on `de5cab9d64e13bb08915139cd3a4758a990abe28`: all four workflows passed (Database `50989942547`, Platform `50989942539`, Production `50989942468`, Playwright `50989942462`); 146 unit tests, 17 PostgreSQL integration tests and 26 browser tests passed. No production deployment or pilot was performed.
