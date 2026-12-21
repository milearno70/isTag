# IS-TAG System Architecture

**Document date:** 2026-12-21  
**Source ref:** `main` at `8d94f54530a145018ff575b127f82964ba0129c4`

## 1. System context

IS-TAG is a modular monolithic web platform. The Next.js application serves both the customer/partner/admin interfaces and versioned API Route Handlers. PostgreSQL is the durable system of record when persistence is enabled; Redis handles short-lived coordination/authentication state. Event/hall reservations and restaurant table reservations are separate domain models.

```mermaid
flowchart LR
  C[Customer browser] --> WEB[Next.js web app]
  P[Restaurant partner browser] --> WEB
  A[Admin browser] --> WEB
  WEB --> API[Next.js API Route Handlers]
  API --> AUTH[Firebase identity / app sessions]
  API --> PG[(PostgreSQL 16 / Prisma)]
  API --> R[(Redis)]
  API --> PAY[Stripe / Epoint adapters]
  API --> SMS[SMS provider adapter]
  API --> AI[Optional AI chat provider]
  API --> OUT[In-app notifications]
  OPS[GitHub Actions maintenance] --> API
  EDGE[Cloudflare / Nginx TLS] --> WEB
```

The diagram describes intended integration boundaries. External provider arrows are not evidence that production credentials or accounts are configured.

## 2. Frontend architecture

- Next.js 16 App Router, React 19 and TypeScript under `apps/web/src/app`.
- Shared UI components under `apps/web/src/components`.
- Client components handle interactive search, reservation, partner and admin experiences.
- Server Route Handlers expose `/api/v1/**`.
- API response contracts are documented in `docs/openapi.yaml`; generated TS types live in `apps/web/src/lib/api/schema.d.ts`.
- Customer flows include discovery, venue detail/menu, event/hall booking, restaurant table booking, reservation history, favorites, waitlist, loyalty, notifications and assistant.
- Partner flows include venue/profile, tables, opening hours/special hours, event orders, table reservation inbox, cancellation policies and analytics.
- Admin flows include partner applications, venue verification, payments, refunds and commission controls.

## 3. Backend and domain boundaries

The backend is a modular monolith implemented with Next.js Route Handlers and shared TypeScript services. It is not a separate microservice deployment.

### Event / hall reservation model

- Prisma `Booking`, `Hall`, `AvailabilityCalendar`, `MenuItem`, `Payment` and `Refund` models.
- Event/hall quote and booking logic remains separate from restaurant table availability.
- Database functions handle event booking creation, expiration, completion and payment transitions.
- Event booking lifecycle includes hold, confirmation, completion, cancellation and expiry.

### Restaurant table reservation model

- `RestaurantTable`, `OpeningHour`, `SpecialOpeningHour`, `TableReservation` and `QRCheckIn`.
- Availability checks venue approval, opening schedule, date override, party size, active table capacity and overlapping reservations. The endpoint fetches eligible tables and reservations intersecting the requested Baku day once, then calculates slot availability in memory.
- Booking chooses the smallest-capacity eligible single table and sorts deterministically.
- PostgreSQL uniqueness/exclusion constraints are the final integrity boundary against conflicting active reservations. Same-key API requests are serialized with a transaction-scoped advisory lock before idempotency lookup and availability calculation; identical retries replay the winning reservation.
- Table bookings currently confirm immediately; table deposits, overnight hours, turnover buffers, table combinations and staff reassignment audit flow are not complete.
- QR tokens are random, returned once and stored as SHA-256 hashes; check-in is single-use.

### Waitlist

- `WaitlistEntry` stores user, venue, requested date/time, party size and offer state.
- Cancellation handlers attempt to create a 10-minute held reservation for the oldest compatible waiter.
- Acceptance transitions the held reservation to confirmed, creates QR check-in state and an in-app notification.
- Active waitlist request identity is protected by a partial unique index over customer/venue/date/interval/party size; a concurrent duplicate replays the winning entry. Customers can cancel their own WAITING/OFFERED entry; cancellation of an offer releases its HELD reservation transactionally.
- Expired-offer promotion locks the offered entry and next waiter; when customer acceptance holds the same entry lock, maintenance waits rather than skipping it and leaving an expired OFFERED row behind. Cancellation handlers also attempt a 10-minute offer for the oldest compatible waiter. A future enhancement is a durable promotion queue for every newly freed interval after a competing reservation wins.

## 4. Authentication and authorization

- Firebase identity lookup and application session resolution are implemented in `firebaseServerAuth.ts` / `authSession.ts`.
- Persisted Prisma roles are `CUSTOMER`, `VENUE_ADMIN`, `VENUE_STAFF`, `SUPER_ADMIN`; API mapping exposes customer/partner/admin roles.
- Partner operations require owner/staff membership for the target venue.
- Admin operations require admin role.
- OTP state and resend limits use Redis outside tests; production requires Redis.
- Production persistence is fail-closed when `DATABASE_URL` or `PRISMA_PERSISTENCE=true` is missing.
- `docs/API_AUTHORIZATION_MATRIX.md` and `scripts/check-api-authorization.mjs` provide a static regression check; runtime tenant-ownership tests remain necessary.

## 5. Database architecture

- PostgreSQL 16 is the durable relational store.
- Prisma schema and ordered SQL migrations are under `prisma/`.
- Models cover users, venues, halls, menus, event availability/bookings, payments/refunds, partner applications, restaurant tables/reservations, opening hours, special hours, reviews, favorites, notifications, waitlist, loyalty, QR check-in and sessions.
- Integrity uses foreign keys, unique constraints, checks, indexes, triggers/functions and exclusion constraints where applicable.
- Production migrations are run via the separate `migrate` Compose profile; do not reset production databases.
- The repository retains mock/Firebase compatibility branches for development and older flows. Production must use PostgreSQL and must never silently fall back to mock storage.

## 6. Payment lifecycle

```mermaid
flowchart TD
  Q[Customer selects event reservation] --> H[Reservation hold]
  H --> C[Checkout session request]
  C --> G[Stripe or Epoint]
  G --> W[Signed provider webhook]
  W --> V[Verify signature, amount, currency and provider event]
  V -->|Valid| DB[Persist payment transition idempotently]
  V -->|Invalid| REJ[Reject callback]
  DB --> N[In-app payment notification]
  DB --> RQ[Refund request if applicable]
  RQ --> STR[Stripe automatic refund / Epoint manual handling]
```

- Payment provider callback is authoritative; frontend return URLs are not sufficient to mark a payment successful.
- Stripe webhook uses timestamped signature validation; Epoint uses its signed payload.
- Stripe Checkout creation uses a stable reservation-scoped idempotency key and bounded provider timeout, preventing duplicate Checkout Sessions on retry after an uncertain network response. Stripe refunds have idempotency/reconciliation handling; Epoint refunds remain manual in the documented state.
- Live credentials, real transactions and provider-specific refund behaviour must be verified in staging.
- Table reservations currently do not use the event/hall deposit flow.

## 7. Notification flow

- Booking/payment/waitlist handlers create persistent in-app notification records in PostgreSQL. Critical notifications can enqueue SMS transactionally when the recipient has a verified phone and explicit consent.
- A bounded worker claims jobs with PostgreSQL `FOR UPDATE SKIP LOCKED`, five-minute leases and lease fencing. Retryable provider failures use bounded retries; permanent failures and exhausted attempts move to DEAD.
- Customer preference changes are audited; worker claims re-check consent and phone verification. Admins can inspect masked delivery records and replay DEAD messages with a reason and duplicate-risk acknowledgement.
- SMS is at-least-once, not exactly-once. An in-flight provider request cannot be recalled after opt-out, and live provider sandbox delivery remains an external release gate.
- QR check-in locks the reservation row, revalidates reservation and QR state, then atomically consumes the token and transitions CONFIRMED → SEATED. Concurrent scans cannot both succeed.
- Customer/partner cancellation commits the reservation status transition and customer notification together.

## 8. Deployment architecture

```mermaid
flowchart TB
  CF[Cloudflare DNS / edge] --> N[Nginx TLS reverse proxy]
  N --> APP[Next.js app container]
  APP --> PG[(PostgreSQL)]
  APP --> RD[(Redis)]
  MIG[One-off migration container] --> PG
  BK[Backup script] --> PG
  BK --> OFF[Encrypted off-host storage - requires setup]
  GH[GitHub Actions] --> MAINT[Maintenance endpoint]
  MAINT --> PG
```

- Production Compose uses an edge network for Nginx/app and a private internal data network for PostgreSQL/Redis.
- Nginx exposes ports 80/443; PostgreSQL/Redis have no public host port mapping in production Compose.
- The app exposes health and readiness endpoints.
- Production secrets are supplied through environment configuration, not committed files.
- Backup/restore scripts and deployment runbooks exist; off-host storage and actual restore drill remain external release gates.

## 9. External integrations and configuration

| Integration | Purpose | Required configuration | Current evidence boundary |
|---|---|---|---|
| Firebase | Identity verification | Firebase project configuration | Source integration exists; production auth posture needs staging verification. |
| PostgreSQL | Durable data | `DATABASE_URL`, `PRISMA_PERSISTENCE=true` | CI migration/integration tests pass on audited commit. |
| Redis | OTP, throttling, locks | `REDIS_URL` | CI uses Redis; production service not evidenced. |
| Stripe | Checkout/webhooks/refunds | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Adapter/tests exist; live transaction not evidenced. |
| Epoint | Checkout/webhooks | `EPOINT_PUBLIC_KEY`, `EPOINT_PRIVATE_KEY` | Adapter/tests exist; refund handling remains manual. |
| SMS | OTP delivery | Twilio or signed HTTPS adapter variables | Provider not evidenced as live. |
| AI provider | Grounded restaurant assistant | `AI_API_KEY`, endpoint and model | Optional; returns configuration error if absent. |
| Cloudflare | DNS/edge | Domain and zone access | Runbook only; not provisioned in repository evidence. |

## 10. Key architectural decisions and constraints

1. Keep event/hall and restaurant table booking as separate domain models and policies.
2. Keep PostgreSQL authoritative for persistent reservations, payments and partner data in production.
3. Treat Redis as coordination state, not the durable source of financial records.
4. Make webhook and reservation transitions idempotent at the database boundary.
5. Treat availability as a query over operating hours, table capacity and interval conflicts—not merely absence of a booking row.
6. Do not add microservices or a generic AI layer without measurable operational need.
7. Table reservation same-key retries serialize through a PostgreSQL advisory transaction lock and payload-aware replay; keep the concurrency regression tests as a release gate.


## 11. Operational query boundaries

- Admin payment and refund list endpoints use database-side `skip/take` pagination, stable `createdAt + id` ordering and independent count queries. Page size is capped at 50 and invalid page parameters return HTTP 400.
- Do not reintroduce unbounded financial-record reads in API handlers. For large datasets, prefer cursor pagination over deep offset pagination after measuring real production volumes.
- Provider calls remain outside database transactions. Persist the state/idempotency boundary first, then reconcile uncertain provider outcomes rather than holding database locks during network I/O.
