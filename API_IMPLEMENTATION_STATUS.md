# API implementation status

## Implemented in the supplied Next route handlers

| Family | Status | Notes |
|---|---|---|
| `/auth/otp/request`, `/auth/otp/verify`, `/auth/me`, `/auth/logout` | Implemented | OTP/session behavior with demo/live SMS boundary. |
| `/venues`, `/venues/:venueId`, `/venues/:venueId/menu` | Implemented | Catalog fallback is deterministic mock data when `API_URL` is unset. |
| `/venues/:venueId/reviews` | Implemented | Public list; authenticated create. |
| `/quotes` | Implemented | Server-side quote calculation from current selection. |
| `/reservations`, `/reservations/:reservationId` | Implemented | Authenticated customer flows with existing store state. |
| reservation cancel, deposit, receipt | Implemented | Receipt generation and payment boundary present. |
| `/partner/*` | Implemented | Partner role enforcement and venue/menu/calendar/order operations. |
| `/admin/*` | Implemented | Admin role enforcement and verification/commission/payment/refund operations. |
| `/payments/*` | Boundary implemented | Live provider credentials and callback configuration remain external. |
| `/providers/status` | Implemented | Reports the configured provider mode. |

## Contract discipline

The OpenAPI file in `docs/openapi.yaml` remains the reference contract. New client code should use the generated schema types and existing `lib/api/server.ts` rather than inventing browser-to-database calls.

## Remaining API work

- Add durable PostgreSQL repository implementations and migrations.
- Add pagination/filter/sort parity to any new public endpoints before exposing them.
- Add API integration tests against an isolated database for reservation conflicts and branch isolation.
- Update the OpenAPI document alongside any contract changes.