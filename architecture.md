# IS-TAG architecture and design

## Product architecture

IS-TAG remains a Next.js App Router application in `apps/web`. Public pages use server entry points and client components where interaction requires local state. Existing API route handlers stay under `/api/v1`; the browser never connects directly to a database. `lib/api/server.ts` chooses an external `API_URL` when configured and otherwise uses the repository's deterministic development store.

The managed project runs the existing workspace command `npm run dev --workspace=apps/web` on port 3000. Deployment remains Next standalone output with runtime secrets supplied through environment configuration.

## Design movement

- **Editorial hospitality / quiet luxury** — 0.41
- **Caspian modernism** — 0.32
- **Gallery-like marketplace** — 0.27

### Chosen direction: Editorial hospitality / quiet luxury

- **Design Movement:** restrained boutique-hotel editorial design with generous margins, tactile photography, and clear reservation affordances.
- **Core Principles:** make the venue the hero; use warm contrast instead of decoration; keep search and booking actions obvious; let operational screens be calm and information-dense.
- **Color Philosophy:** deep charcoal anchors trust and evening hospitality, warm ivory keeps the page tactile, muted olive brings a local/natural note, and antique gold marks the moments that deserve attention.
- **Layout Paradigm:** a long-form editorial rail: immersive hero, overlapping search, horizontal category navigation, then alternating image/text stories and compact venue cards.
- **Signature Elements:** gold micro-labels, rounded image corners with quiet shadows, and a serif italic accent for the emotional word in a headline.
- **Interaction Philosophy:** filters should feel like invitations, not forms; compare and reserve actions should confirm progress without visual noise; mobile controls remain thumb-friendly.
- **Animation:** short, low-amplitude transitions only; respect `prefers-reduced-motion`; no looping decorative animation.
- **Typography System:** Plus Jakarta Sans for interface, Playfair Display italic for emotional editorial accents, with sentence-case headlines and compact uppercase labels for navigation cues.
- **Brand Essence:** the considered way to find and book Azerbaijan's most memorable venues. **Warm, discerning, dependable.**
- **Brand Voice:** precise and inviting. Example lines: “Find the room your moment deserves.” and “Compare the details. Keep the feeling.”
- **Wordmark & Logo:** a compact IS-TAG wordmark paired with a four-square mark, evoking a floor plan, a table setting, and a set of choices.
- **Signature Brand Color:** antique gold `#B99A62`.

## Infrastructure boundaries

The managed server and database capabilities are enabled for the project. The application uses its existing mock/Firebase adapters by default, while the reservation write/read path can opt into the Prisma/PostgreSQL repository when `DATABASE_URL` is configured and `PRISMA_PERSISTENCE=true`. The code explicitly exposes demo/unconfigured provider states rather than fabricating successful SMS or payment results.

## Phase 3 persistence cutover

`lib/prismaRepository.ts` calls the PostgreSQL `istag_create_booking` function, which owns row locking, idempotency, cross-slot conflict detection, pricing, and the 15-minute hold. The reservations route selects this repository only when the feature flag is enabled; otherwise it retains the deterministic mock adapter used by Preview and unit tests. This makes the cutover reversible without hiding provider failures.

The next milestone should migrate the remaining route families behind the same interface: catalogue and availability reads, menus and partner mutations, payment confirmation/refunds, reviews, and auth/session persistence. Each repository method should map API DTOs at the boundary, use Prisma transactions or the existing PostgreSQL functions for state transitions, and preserve the current mock adapter as a test double until parity tests pass. The isolated concurrency suite is `npm run test:db --workspace=apps/web` and requires a migrated PostgreSQL 16 instance.
