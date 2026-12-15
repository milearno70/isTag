# IS-TAG database schema plan

The requested production model is relational and should use PostgreSQL with Prisma or an equivalent ORM. The supplied repository does not yet contain migrations, so this file is a target schema, not a claim that the managed database is already populated.

## Core entities

- `User(id, phone, name, role, createdAt, updatedAt)` — roles: USER/PARTNER/ADMIN.
- `RestaurantBrand(id, name, slug, description, logoUrl, createdAt, updatedAt)` — optional grouping for chains.
- `RestaurantBranch(id, brandId nullable, name, slug, address, district, latitude, longitude, phone, createdAt, updatedAt)` — every reservation belongs to one branch.
- `Venue(id, branchId, type, status, coverUrl, rating, reviewCount, minPerPerson, maxCapacity)` — public discoverable venue record.
- `Hall(id, venueId, name, capacity, description, createdAt, updatedAt)` — reservable unit.
- `Menu(id, venueId, name, currency, active, createdAt, updatedAt)` and `MenuItem(id, menuId, category, name, description, pricePerPerson, available)`.
- `Reservation(id, userId, hallId, date, startAt, endAt, guests, status, idempotencyKey, quoteTotal, depositAmount, createdAt, updatedAt)`.
- `HallBlock(id, hallId, date, reason, createdBy, createdAt)`.
- `Review(id, userId, venueId, rating, comment, eventType, createdAt, updatedAt)`.
- `PartnerApplication(id, applicantUserId nullable, venueName, category, contactPhone, status, reviewedBy, reviewedAt)`.
- `Payment(id, reservationId, provider, providerReference, amount, status, createdAt, updatedAt)`.
- `Refund(id, paymentId, amount, status, reason, createdAt, updatedAt)`.
- `UserPreference(id, userId unique, locale, darkMode, createdAt, updatedAt)`.

## Integrity rules

1. Foreign keys use restrictive deletes for live reservations/payments; soft-delete or status transitions are preferred for public venues.
2. Unique constraints: brand slug, branch slug within brand, venue slug, menu item identity within menu, `(userId, idempotencyKey)` for reservation creation.
3. Index `Reservation(hallId, date, startAt, endAt)` and `HallBlock(hallId, date)` for availability.
4. PostgreSQL exclusion constraint over a `tstzrange(startAt, endAt, '[)')` scoped by `hallId` must prevent overlapping reservations for active statuses. If event dates are day-level only, store a normalized day range and use a transaction plus exclusion constraint.
5. Reservation creation must run in a transaction, re-check block status, and return a conflict on duplicate idempotency keys.
6. Ratings should be derived from reviews or updated transactionally; clients must not supply the aggregate rating.

## Current status

The current Preview uses the repository's deterministic mock/Firebase boundary. Implementing this schema is the next production backend milestone and is intentionally not represented as working until migrations and concurrency tests exist.