# Backend implementation report

## Current implementation

The supplied repository implements a modular set of Next.js route handlers under `apps/web/src/app/api/v1`. The handlers delegate domain behavior to `lib/mockStore.ts`, `lib/quote.ts`, `lib/reservation.ts`, provider adapters, and role/session helpers. This preserves separation between HTTP validation, authorization, and domain operations within the current MVP architecture.

Implemented route families include auth/OTP, venues, menus, reviews, quotes, reservations, receipt generation, partner venue/menu/calendar/order operations, admin verification/commission/payments/refunds, provider status, and payment/webhook boundaries.

## Security behavior preserved

- Session cookies are HTTP-only and use HTTPS-safe `SameSite=None; Secure` behavior in the embedded Preview case.
- Customer, partner, and admin handlers call server-side role/session guards.
- Payment webhook handlers validate provider signatures before applying state changes.
- Passwords are not part of the current OTP flow; no plaintext password storage was introduced.
- Provider failures are surfaced as explicit errors rather than successful payment/SMS states.

## Not claimed as production complete

- Durable PostgreSQL persistence and Prisma migrations are not present in the supplied code.
- Live SMS delivery requires Twilio or another configured gateway.
- Live payments require Epoint/Stripe credentials and webhook configuration.
- Firestore support requires Firebase credentials and deployment configuration.

## Recommended next backend milestone

Introduce a repository interface over the current store, implement it with Prisma/PostgreSQL, add migration/seed scripts, then run the reservation conflict suite against an isolated database. Keep the current store as a deterministic test adapter until parity is verified.