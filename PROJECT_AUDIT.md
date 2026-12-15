# IS-TAG project audit

## Scope

This audit records the state of the supplied repository before managed-project implementation. The codebase is an existing Next.js 16 / React 19 / TypeScript monorepo under `apps/web`; it was not replaced.

## Current architecture

- **Frontend:** Next.js App Router, server-rendered route entry points, client components for stateful UI, Tailwind CSS 4, Plus Jakarta Sans + Playfair Display.
- **API surface:** Next.js route handlers under `apps/web/src/app/api/v1`, with consistent JSON error envelopes and role checks in the existing modules.
- **Data layer:** `mockData.ts` and `mockStore.ts` provide development catalog, reservation, menu, review, partner, admin, payment, and OTP behavior. `firestoreRepo.ts` / Firebase helpers exist as an integration path.
- **Contracts:** `docs/openapi.yaml` is the primary API contract and generated TypeScript types are present at `apps/web/src/lib/api/schema.d.ts`.
- **Testing:** Vitest tests cover filters, admin, partner, provider, quote, and reservation logic.
- **Deployment shape:** Next standalone output is configured. The repository includes environment examples and Firebase/Firestore blueprints; a PostgreSQL migration layer is not present.

## Implemented and working in the repository

- Premium, responsive venue discovery homepage with hero, category filtering, catalogue cards, compare CTA, language switcher, theme toggle, and partner CTA.
- Venue listing and detail routes, including menus, halls, reviews, availability and reservation entry points.
- Customer flows for OTP authentication, profile, reservations, payment handoff, cancellation, and receipt download.
- Compare basket with a maximum of three venues.
- Partner dashboard route and API handlers for venues, dishes, packages, calendar blocks, and orders.
- Admin dashboard route and API handlers for venues, partner applications, commissions, payments, refunds, and verification.
- Session cookie handling includes iframe-safe `SameSite=None; Secure` behavior when the request is HTTPS.
- Development fallback behavior when `API_URL` is absent, allowing the frontend to render against the local store.

## Partial or environment-dependent areas

- The default runtime is a local in-memory/mock store. It is suitable for product preview and deterministic tests, but it is not a durable production database.
- Firebase/Firestore support is present but requires the corresponding environment configuration and provider setup.
- SMS delivery and payment providers use safe integration boundaries and report demo/unconfigured modes rather than claiming live delivery or payment success.
- The brief requests PostgreSQL/Prisma. No PostgreSQL schema, migration, Prisma client, or database test setup exists in the supplied repository; this audit does not claim that work is complete.
- The repository contains an OpenAPI draft, not a generated backend service independent of Next route handlers.

## Risks found

1. Venue images live under repository-level `src/assets/images` while UI URLs use `/images/...`; managed Preview needs the assets available in the Next public path.
2. The old README still describes an early mock-server workflow and does not describe the current route set.
3. The visual system is already coherent but uses a navy/gold palette rather than the newer charcoal/ivory/olive hospitality direction in the brief.
4. QA checklist still has responsive, empty/error state, browser, and keyboard checks marked incomplete.
5. Git history is shallow in the imported source checkout; changes should be committed as a normal project checkpoint without rewriting history.

## Audit conclusion

The correct path is incremental completion: preserve the current customer and operations flows, make the managed Preview runnable, fix asset delivery, align the visual system with the IS-TAG hospitality brief, document current backend/data boundaries, and validate with existing typecheck, lint, test, build, and HTTP checks. Production PostgreSQL, live SMS, and live payment claims remain explicitly dependent on provider/database configuration.