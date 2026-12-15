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
- [ ] Refactor API handlers from the mock store to repository/service calls; intentionally paused until the user confirms the next phase.
- [ ] Add a production database concurrency test against an isolated PostgreSQL environment.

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

## Known remaining work

Live PostgreSQL persistence, repository/service endpoint cutover, live SMS delivery, and live payment provider configuration require the next explicitly approved phase and provider setup. The UI and safe integration boundaries remain in place; no live success is claimed.

## Previous validation evidence

- [x] Managed Preview listening on port 3000.
- [x] Previous `npm run typecheck` passed.
- [x] Previous `npm run lint` passed.
- [x] Previous `npm run test` passed: 6 files, 43 tests.
- [x] Previous `npm run build` passed with Next.js 16.5.1.
- [x] Previous HTTP route and screenshot checks passed.
