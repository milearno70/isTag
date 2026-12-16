# IS-TAG PostgreSQL schema

The database layer uses PostgreSQL 16 with Prisma. The canonical model is `prisma/schema.prisma`; the schema is built by the initial migration, the business-logic/payment migration, and the forward-only integrity migration `prisma/migrations/20261216220000_database_integrity/migration.sql`. The idempotent catalog/test-data seed is `prisma/seed.ts`.

## Local database strategy

The managed Webdev database capability is MySQL-compatible, while the production plan explicitly requires PostgreSQL 16. The repository therefore includes `docker-compose.yml` with a local `postgres:16-alpine` service. Start it with `docker compose up -d postgres`, copy `.env.example` to `.env`, then run `npm run db:migrate` and `npm run db:seed`. The Compose password is a development default only and must not be used in a deployed environment.

No production database credentials are committed. The current Preview/API mock boundary remains unchanged in Phase 1; endpoint migration to repository/service calls is a later, explicitly gated phase.

## Ten core tables

- `users` stores verified phone identities and the four production roles: `CUSTOMER`, `VENUE_ADMIN`, `VENUE_STAFF`, and `SUPER_ADMIN`.
- `venues` stores the public venue catalogue, ownership, category/status, Baku location, cover/description, and transactional rating aggregate.
- `halls` stores reservable units with `min_capacity`, `max_capacity`, `base_rent_fee`, and JSON `photos`.
- `menu_items` stores both menu/birthday sets and extras. `items` preserves the existing dish payload while `price_per_person`, `fixed_price`, and `discount_pct` provide relational pricing fields.
- `availability_calendar` stores one row per hall/date/slot for `FULL_DAY`, `DAY`, and `EVENING` availability states.
- `bookings` stores the customer, venue, hall, event date/slot, `booking_code`, guest count, quote/deposit amounts, discount, status, and idempotency key.
- `reviews` stores one review per booking with separate overall, food, service, and cleanliness scores.
- `payments` stores idempotent provider transactions, commission splits, and payment status.
- `refunds` stores refund requests and provider references, with amount limits enforced against the payment.
- `partner_applications` stores partner onboarding requests and review status.

## Integrity rules and indexes

The migration includes foreign keys with restrictive deletion for users, venues, halls, and bookings; cascading deletion is limited to catalogue children and availability rows. It adds unique keys for phone, venue slug, hall name per venue, menu item name per venue, hall/date/slot availability, booking code, booking idempotency, and one review per booking.

PostgreSQL checks enforce capacity, non-negative money/count fields, payment arithmetic, 0–100 discounts, and 1–5 review scores. The `btree_gist` exclusion constraint prevents active `HELD`/`CONFIRMED` bookings from overlapping in the same hall/date/slot range; `FULL_DAY` conflicts with both partial slots while `DAY` and `EVENING` can coexist. Refund and review triggers enforce cross-record ownership and amount rules. The booking function uses a transaction and hall row lock for idempotent, concurrent-safe reservation creation.

Indexes cover venue discovery, ownership, hall capacity, menu availability, date/status availability lookup, booking conflict lookup, booking history, and review feeds.

## Seed contents

`prisma/seed.ts` seeds all six Baku venues, their halls and hall photos, standard and birthday menu sets, fixed-price extras, 120 days of all availability slots, verified customer/partner/admin/staff users, one completed booking with payment and review, and a partner application. Re-running the seed is safe: catalogue records, users, availability, booking, payment, and review use duplicate-safe upserts.

## Phase 1 boundary

This phase establishes and validates the database contract only. The existing UI, translation keys, mock business logic, and API handlers are intentionally preserved. Repository/service extraction, endpoint cutover, RBAC enforcement, Redis locks, background jobs, and production provider wiring require the user's explicit confirmation to continue to Phase 2.
