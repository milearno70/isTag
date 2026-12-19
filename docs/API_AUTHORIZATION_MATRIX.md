# IS-TAG API authorization matrix

This matrix is the route-level security contract for the Next.js Route Handlers under `apps/web/src/app/api`. It is checked in CI by `node scripts/check-api-authorization.mjs`.

## Access classes

| Access class | Required control |
|---|---|
| Customer-owned resource | Valid session/Firebase identity, CUSTOMER role where required, and database ownership check before reading or mutating the resource. |
| Partner-owned resource | Valid identity, PARTNER role, and venue owner/staff membership check for the target venue or reservation. |
| Administrator operation | Valid identity and ADMIN role. Mutations must validate state, amount, reason and idempotency where applicable. |
| Provider callback | Verify the provider-specific signature over the original request payload before any state mutation; reject malformed, replayed or mismatched callbacks. |
| Internal maintenance | Strong `CRON_SECRET` (minimum 32 bytes), constant-time bearer comparison and PostgreSQL persistence. |
| Public read/utility | Explicitly listed below; return only approved/public data and never expose customer PII, session data or provider credentials. |
| Public authentication | OTP request must claim a Redis resend throttle; OTP verification must enforce expiry, bounded attempts and atomic one-time challenge consumption. |

## Explicitly public handlers

These handlers are intentionally unauthenticated. Adding a new public route or method requires updating the allowlist and this document in the same pull request.

| Method and route | Rationale / mandatory control |
|---|---|
| `GET /api/health` | Liveness only. |
| `GET /api/ready` | Dependency/configuration readiness only; no secrets. |
| `POST /api/v1/auth/logout` | Idempotently revokes the presented session and clears the cookie. |
| `POST /api/v1/auth/otp/request` | OTP challenge creation; Redis resend claim and provider throttling required. |
| `POST /api/v1/auth/otp/verify` | Challenge completion; expiry, five-attempt ceiling and atomic one-time consumption required. |
| `GET /api/v1/discover` | Searches approved venues only. |
| `GET /api/v1/halls/[hallId]/availability` | Public availability, no customer booking data. |
| `POST /api/v1/partner-applications` | Validated public partner lead submission. |
| `POST /api/v1/partner/applications` | Validated public partner lead submission. |
| `POST /api/v1/payments/webhook` | Signed payment-provider callback only. |
| `GET /api/v1/providers/status` | Provider mode metadata only; never credentials. |
| `POST /api/v1/quotes` | Stateless quote calculation; no booking/payment mutation. |
| `GET /api/v1/venues` | Public approved venue catalogue. |
| `GET /api/v1/venues/[venueId]` | Public approved venue profile. |
| `GET /api/v1/venues/[venueId]/menu` | Public approved venue menu. |
| `GET /api/v1/venues/[venueId]/reviews` | Published reviews only. |
| `GET /api/v1/venues/[venueId]/table-availability` | Public availability, no customer identity or booking details. |

## Protected route families

- `/api/v1/auth/me`: session required for profile read/update.
- `/api/v1/favorites`, `/api/v1/loyalty`, `/api/v1/notifications`: authenticated user scope; records must be filtered by the current database user.
- `/api/v1/reservations`, `/api/v1/table-reservations`, `/api/v1/waitlist`, QR-token and cancellation routes: authenticated customer ownership; partner mutations additionally require ownership/staff membership.
- `/api/v1/partner/**`: PARTNER role plus resource-level venue owner/staff check for tenant-specific mutations and reads.
- `/api/v1/admin/**`: ADMIN role for every method.
- `/api/v1/payments/checkout`, `complete`, `verify-return`: authenticated booking owner and payment-state validation.
- `/api/v1/assistant`: authenticated user and request limits.
- `/api/v1/qr/check-in`: PARTNER role plus owner/staff membership for the reservation's venue.
- `/api/v1/internal/maintenance`: CRON bearer secret and persistence gate.

## CI enforcement and limitations

The static audit discovers every exported HTTP method in every `route.ts` file. Every handler must either contain a recognized authentication/role/tenant/session/signature/cron guard or be explicitly allowlisted above. It also verifies the special controls for OTP, logout and payment webhooks.

This is a regression tripwire, not a substitute for runtime authorization tests or a formal security review. A guard call in source does not prove the correct resource ownership predicate is used. Runtime E2E tests therefore exercise customer/partner/admin role denials, partner cross-tenant IDOR attempts, customer booking ownership, QR check-in authorization and admin venue verification. New routes must add both a route-level policy and a runtime test.
