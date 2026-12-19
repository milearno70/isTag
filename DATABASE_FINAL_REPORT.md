# IS-TAG database report (16 December 2026)

Base commit: `087e624`. Branch: `db/integrity-hardening`. PostgreSQL 16.15.

**Status:** the SQL layer is tested on PostgreSQL 16. The Prisma layer (client, `prisma migrate`, the seed through Prisma, type-check, build) is **not verified**. The backend is **not fully cut over**: keep `PRISMA_PERSISTENCE=false` in production.

## 1. Initial architecture

- 10 tables (`users`, `venues`, `halls`, `menu_items`, `availability_calendar`, `bookings`, `reviews`, `payments`, `refunds`, `partner_applications`), 2 migrations, PL/pgSQL functions for booking, expiry and payment, 2 staff views.
- Already good: a `btree_gist` exclusion constraint against overlapping active bookings, review triggers, unique idempotency keys, restrictive deletes on bookings and money.
- The application still runs on an in-memory/JSON mock store. Only reservation create/list can use PostgreSQL, behind `PRISMA_PERSISTENCE=true`.

## 2. Problems found

Reproduced on PostgreSQL 16 before the fix:

| # | Problem |
|---|---|
| 1 | A 0.01 AZN payment confirmed a booking |
| 2 | A second payment on a confirmed booking was accepted silently |
| 3 | Refunds could exceed the payment |
| 4 | Cancelling left the calendar closed, so the date could not be rebooked |
| 5 | A cancelled booking could be set back to CONFIRMED |
| 6 | A booking could name a venue that does not own its hall |
| 7 | A partner block could be placed over an active booking |
| 8 | In an Asia/Baku session the 15-minute hold lasted 4 h 15 min |
| 9 | A reused idempotency key with a different date returned the old booking |

Found by reading the code:

- The Prisma adapter returned AZN where the API contract uses qəpik (100x too small).
- The seed replaced the API catalogue with different venues and random IDs, so every PostgreSQL booking from the app would be "not found".
- The adapter stored a price computed differently from the quote shown to the customer, and listed bookings by the session user ID instead of the database ID.
- Late payments raised an error and were not recorded.
- Unknown or foreign-venue menu item IDs were skipped, undercharging the booking.
- Docker: dependencies are installed with `--ignore-scripts` and nothing ran `prisma generate`. A build without the generated client fails type-check (observed here).
- Redis used `allkeys-lru`, which can evict sessions and locks.

## 3. Changes

New migration `20261216210000_integrity_hardening` (earlier migrations untouched):

- Columns `venues.rejection_reason`, `partner_applications.category`; FK `partner_applications.reviewed_by -> users`; index `refunds(payment_id)`.
- CHECK constraints for phone format, non-negative amounts, AZN currency, deposit <= total, commission + net = gross. Added `NOT VALID`: new and updated rows are enforced, historical rows are not rejected. Note that **updating** an old invalid row will fail.
- Triggers: booking state machine and hall/venue match; calendar follows bookings; partner block guard; payment/venue and refund/payment match; refund cap; payment status after processed refunds.
- Functions: `istag_create_booking` and `istag_confirm_payment` keep their signatures; new `istag_create_quoted_booking`, `istag_cancel_booking`; all booking/payment timestamps are UTC.
- Repairs calendar rows left closed by earlier cancellations (only rows with system-written notes).

Other files: `schema.prisma` mirrors the new columns; `prismaRepository.ts` fixed; reservations route maps `IST01` to 409; seed rewritten around the API catalogue; `verify_db.sql` made self-contained; `Dockerfile` installs openssl; `prebuild` runs `prisma generate`; Redis uses `noeviction`; new `prisma/tests/`.

### Behaviour changes to agree with the backend developer

| Change | Before | Now |
|---|---|---|
| Late or duplicate payment | error, or accepted | recorded, plus a `REQUESTED` refund; check the returned `booking_status` and the refunds table |
| Payment amount on a held booking | any | must equal deposit or total |
| Reused key, different request | old result | SQLSTATE `IST01` |
| Unknown menu item | ignored | SQLSTATE `P0002` |
| Status changes | any | HELD -> CONFIRMED/CANCELLED/EXPIRED; CONFIRMED -> COMPLETED/CANCELLED |
| Seed | 6 demo venues | 6 API catalogue venues. Existing databases keep the old ones, so they show 12; `buta-palace` becomes `buta-palace-catalog` for the new row |

## 4. Tests actually run

| Test | Result |
|---|---|
| All 3 migrations on an empty database (via `psql`) | passed |
| `prisma/tests/integrity.sql` | 36 passed, 0 failed |
| `prisma/verify_db.sql` | 7/7 passed |
| `prisma/tests/concurrency.sh` (20 parallel bookings, 10 retries, 10 webhooks, 20 block/booking races) | 7/7 passed, 3 runs |
| Upgrade of an old-seed database (on an earlier draft of the migration) | applied, counts unchanged, constraints validated, 33/33 |
| Upgrade with a stale calendar row (final migration) | HELD -> FREE |
| Seed run twice (**test stand-in over `pg`, not Prisma**) | passed; counts identical on rerun in the draft run |
| Adapter quote vs API quote, 14 combinations (**same stand-in**) | 14/14 |
| Unit tests excluding the database suite | 46/46 |
| ESLint | exit 0 |

## 5. Failed or unverified

- `tsc --noEmit`: 7 errors, all in Prisma-using files because the client could not be generated. `next build` failed for this reason on the base commit. **Re-run after `prisma generate`.**
- Prisma engine downloads (`binaries.prisma.sh`) are blocked in this environment. Building them from source was stopped by an automated safety check and was not retried.
- Therefore not run: `prisma validate`, `generate`, `migrate deploy`, schema drift check, `db seed`, `test:db`.
- Docker image build and Redis behaviour with a live server: not run.

Run these on a normal machine:

```bash
npm ci
docker compose up -d postgres redis
npx prisma validate && npx prisma generate
npx prisma migrate deploy
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script
npm run db:seed
DATABASE_URL=... npm run test:db --workspace=apps/web
npm run typecheck && npm run build
# disposable database only (PGHOST, PGUSER, PGPASSWORD, PGDATABASE):
psql -v ON_ERROR_STOP=1 -f prisma/tests/integrity.sql && prisma/tests/concurrency.sh
```

In the `migrate diff` output, look for unexpected DROPs. Triggers, CHECKs and functions are not represented in `schema.prisma`.

## 6. Remaining work

1. Move the other routes to PostgreSQL: reservation detail/cancel/receipt/deposit, payments and webhook, partner blocks/menu/calendar, availability, admin, applications, reviews, sessions/users. Until then, **with the flag on, a booking created in PostgreSQL cannot be paid or cancelled through the app, and partner blocks made in the app are not seen.**
2. Nothing sets `COMPLETED`, and expiry runs only when called. Schedule both.
3. Refund policy for cancellations is undecided (`docs/aciq-suallar.md`, question 5); cancel creates no refund.
4. The staff views are not access control: no database roles or grants exist, and the views are not filtered by venue. Enforce in the backend.
5. `TIMESTAMP(3)` rows written earlier by a non-UTC session keep their offset.
6. Outside the database: `getWebhookSecret()` falls back to a secret committed in the source. If `PAYMENT_WEBHOOK_SECRET` is unset in production, payment webhooks can be forged.

## 7. Backend developer guide

Set `DATABASE_URL` (and `REDIS_URL`) in the environment, never in source. Do not run the seed in production.

| Action | Call |
|---|---|
| Book (API) | `istag_create_quoted_booking(user, hall, date, slot, guests, price_per_person_azn, idempotency_key, 20)` with a price computed on the server |
| Book (DB menu pricing) | `istag_create_booking(...)` |
| Confirm payment (after verifying the signature) | `istag_confirm_payment(booking, provider, tx_id, idempotency_key, amount_azn, payload)` |
| Cancel | `istag_cancel_booking(booking, user)` |
| Block a date | upsert `availability_calendar` with `status='BLOCKED'` |
| Expire holds | `istag_expire_held_bookings()` |

Errors: `23P01` slot taken (409), `IST01` key conflict (409), `P0002` not found (404), `22023` invalid input (422), `P0001` not allowed (409/422), `23514` rule violation (422), `40P01` deadlock (retry).

Mapping to the API contract: money AZN x 100 = qəpik; commission percent x 100 = `commissionBps`; `VENUE_ADMIN`/`VENUE_STAFF` -> `PARTNER`, `SUPER_ADMIN` -> `ADMIN`; payment `SUCCEEDED` -> `PAID`; refund `REQUESTED`/`APPROVED` -> `PENDING`, `PROCESSED` -> `DONE`, `REJECTED` -> `FAILED`. The new-venue commission default is 10% in the database and 8% in the mock store; confirm which is intended.
