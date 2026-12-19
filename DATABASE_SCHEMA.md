# IS-TAG PostgreSQL schema

Phase 1 adds the requested PostgreSQL 16 and Prisma foundation. The canonical model is `prisma/schema.prisma`, the initial migration is `prisma/migrations/20261215171800_init/migration.sql`, and the idempotent catalog/test-data seed is `prisma/seed.ts`.

## Local database strategy

The managed Webdev database capability is MySQL-compatible, while the production plan explicitly requires PostgreSQL 16. The repository therefore includes `docker-compose.yml` with a local `postgres:16-alpine` service. Start it with `docker compose up -d postgres`, copy `.env.example` to `.env`, then run `npm run db:migrate` and `npm run db:seed`. The Compose password is a development default only and must not be used in a deployed environment.

No production database credentials are committed. The current Preview/API mock boundary remains unchanged in Phase 1; endpoint migration to repository/service calls is a later, explicitly gated phase.

## Seven core tables

- `users` stores verified phone identities and the four production roles: `CUSTOMER`, `VENUE_ADMIN`, `VENUE_STAFF`, and `SUPER_ADMIN`.
- `venues` stores the public venue catalogue, ownership, category/status, Baku location, cover/description, and transactional rating aggregate.
- `halls` stores reservable units with `min_capacity`, `max_capacity`, `base_rent_fee`, and JSON `photos`.
- `menu_items` stores both menu/birthday sets and extras. `items` preserves the existing dish payload while `price_per_person`, `fixed_price`, and `discount_pct` provide relational pricing fields.
- `availability_calendar` stores one row per hall/date/slot for `FULL_DAY`, `DAY`, and `EVENING` availability states.
- `bookings` stores the customer, venue, hall, event date/slot, `booking_code`, guest count, quote/deposit amounts, discount, status, and idempotency key.
- `reviews` stores one review per booking with separate overall, food, service, and cleanliness scores.

## Integrity rules and indexes

The migration includes foreign keys with restrictive deletion for users, venues, halls, and bookings; cascading deletion is limited to catalogue children and availability rows. It adds unique keys for phone, venue slug, hall name per venue, menu item name per venue, hall/date/slot availability, booking code, booking idempotency, and one review per booking.

PostgreSQL checks enforce capacity, non-negative money/count fields, 0–100 discounts, and 1–5 review scores. The `btree_gist` exclusion constraint prevents active `HELD`/`CONFIRMED` bookings from overlapping in the same hall/date/slot range; `FULL_DAY` conflicts with both partial slots while `DAY` and `EVENING` can coexist. Review triggers require a completed booking owned by the reviewer and keep venue rating aggregates synchronized.

Indexes cover venue discovery, ownership, hall capacity, menu availability, date/status availability lookup, booking conflict lookup, booking history, and review feeds.

## Seed contents

`prisma/seed.ts` imports the existing deterministic mock catalogue rather than duplicating it. It seeds all six Baku venues, their halls and hall photos, standard and birthday menu sets, extras, 120 days of availability slots, and one verified test user for each requested role. Re-running the seed is safe: catalogue records and users are upserted and availability uses duplicate-safe inserts.

## Phase 1 boundary

This phase establishes and validates the database contract only. The existing UI, translation keys, mock business logic, and API handlers are intentionally preserved. Repository/service extraction, endpoint cutover, RBAC enforcement, Redis locks, background jobs, and production provider wiring require the user's explicit confirmation to continue to Phase 2.

## Current state (migration 20261216210000_integrity_hardening)

Ten tables: the seven above plus `payments`, `refunds` and `partner_applications`. The API-facing rules, functions and seed contents are described in `DATABASE_FINAL_REPORT.md`; where it differs from the Phase 1 text above, the report is current.
