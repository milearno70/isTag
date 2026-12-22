# IS-TAG implementation progress

## Phase 1 — Audit

- [x] Inspect repository structure, package scripts, routes, API handlers, data adapters, tests, docs, and assets.
- [x] Create `PROJECT_AUDIT.md`.
- [x] Preserve existing application architecture and route behavior.

## Phase 2 — Architecture and design

- [x] Initialize a flexible managed Web project with server and database capability enabled.
- [x] Register managed TypeScript/JavaScript/JSON/CSS diagnostics.
- [x] Create `architecture.md` and `requirements.md`.
- [x] Add a route manifest for the managed Preview.

## Phase 3 — Data and backend boundary

- [x] Document the current mock/Firebase data boundary and its limitations.
- [x] Preserve existing OpenAPI-aligned Next route handlers.
- [x] Add PostgreSQL 16 Prisma datasource and generated client tooling.
- [x] Add the seven-table relational schema with enums, foreign keys, indexes, unique keys, PostgreSQL check/exclusion constraints, and review/rating triggers.
- [x] Add the initial migration under `prisma/migrations/20261215171800_init`.
- [x] Add `prisma/seed.ts` for six Baku venues, halls/photos, menu and birthday sets, extras, 120 days of availability slots, and all four requested test roles.
- [x] Add a local PostgreSQL 16 Compose service and non-secret environment template.
- [~] Begin the API persistence cutover with an opt-in Prisma repository for reservation creation/listing; remaining route families stay on the compatibility adapter until parity work is complete.
- [x] Add an isolated PostgreSQL concurrency test for the atomic reservation function (skips when `DATABASE_URL` is absent).

## Phase 2 — Redis soft-locks and session state

- [x] Add `ioredis` and a Redis 7 Compose service with healthcheck and persistent volume.
- [x] Move API OTP challenges, 60-second resend throttling, five-attempt counting, and seven-day HTTP sessions to the Redis state adapter.
- [x] Convert API session and role guards to asynchronous Redis-backed lookups.
- [x] Add atomic 15-minute reservation locks with `SET NX EX 900` semantics.
- [x] Enforce cross-slot conflicts: `FULL_DAY` blocks `DAY` and `EVENING`, while either partial slot blocks `FULL_DAY`.
- [x] Release locks on cancellation and failed reservation creation; extend confirmed-payment locks for one day.
- [x] Preserve synchronous mock-store helpers for the existing unit-test suite when Redis is unavailable in the sandbox.
- [x] Add unit coverage for cross-slot lock races and ownership-safe release.

## Phase 4 — Frontend

- [x] Preserve existing homepage, catalogue, detail, compare, reservation, partner, and admin routes.
- [x] Make repository images available from the Next public path.
- [x] Improve hospitality palette and editorial hierarchy.
- [x] Add explicit how-it-works and partner value sections to the home experience.
- [x] Keep language, dark mode, mobile navigation, focus states, loading, and error routes intact.

## Phase 5 — Integration and validation

- [ ] Start the managed Preview and verify route HTTP responses.
- [ ] Run typecheck, lint, tests, and production build after Phase 1 changes.
- [ ] Apply the migration and seed against PostgreSQL 16 when a database runtime is available.
- [ ] Capture desktop and mobile screenshots for visual review.
- [ ] Reconcile any runtime/build failures.

## Phase 6 — Performance and bundle analysis

- [x] Baseline production output and identify the largest client chunks and static assets.
- [x] Defer Firebase/Auth and Firestore runtime modules from the global initial provider path.
- [x] Recompress public venue images and remove verified-unused duplicate source copies.
- [x] Record bundle and asset measurements in `PERFORMANCE_ANALYSIS.md`.
- [ ] Capture managed Preview Lighthouse/browser-trace metrics for LCP, initial JavaScript transfer, and route navigation.

## Known remaining work

Live PostgreSQL repository persistence, cleanup of the legacy mock domain adapter, automatic expiry workers, live SMS delivery, and live payment provider configuration remain. Redis-backed routes require `REDIS_URL`; when it is absent, the sandbox/test compatibility adapter is used so the existing Preview and tests remain functional. The UI and safe integration boundaries remain in place; no live provider success is claimed.

Phase 3 now has a reversible persistence seam: set `PRISMA_PERSISTENCE=true` with a migrated PostgreSQL 16 database to exercise the reservation repository. The next milestone is full repository parity for catalogue, partner/admin, payment, review, and session operations.

## Previous validation evidence

- [x] Managed Preview listening on port 3000.
- [x] Previous `npm run typecheck` passed.
- [x] Previous `npm run lint` passed.
- [x] Previous `npm run test` passed: 6 files, 43 tests.
- [x] Previous `npm run build` passed with Next.js 16.5.1.
- [x] Previous HTTP route and screenshot checks passed.

## 2026-12-22: walk-in E2E fixture fix

- Root cause: the fixture used weekly hours 12:00–11:59, so a 60-minute walk-in started between about 10:59 and 11:59 venue time did not fit (`VENUE_CLOSED`). Parallel edits of weekday 0 were a second risk.
- Fix: the test now sets special hours for the current venue-local date only. Production opening-hours validation is unchanged.
- Verified locally: the new windows accept a 60-minute visit for all 1440 start minutes; lint (0 errors), typecheck, unit tests (144 passed, 19 DB tests skipped).
- Not verified locally: PostgreSQL integration tests, Playwright E2E (Prisma engines could not be downloaded). Confirm in GitHub Actions.
