# IS-TAG

IS-TAG is a restaurant and event-venue discovery and booking platform. The application includes a public catalogue, venue profiles, event/hall reservations, partner and admin workflows, payments, reviews, and a PostgreSQL-backed restaurant table-booking foundation.

## Technology

- Next.js 16, React 19, TypeScript and Tailwind CSS
- PostgreSQL 16 with Prisma
- Redis for OTP/session state, reservation locks and rate limiting
- Stripe and Epoint payment adapters
- Firebase authentication and OTP/SMS provider adapters

## Local development

Requirements: Node.js 24.12+, npm 10+, Docker Desktop or Docker Engine.

1. Install dependencies from the repository root:
   ```bash
   npm install
   ```
2. Copy environment templates:
   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env.local
   ```
   On Windows PowerShell use `Copy-Item` instead of `cp`.
3. Start PostgreSQL and Redis:
   ```bash
   docker compose up -d postgres redis
   ```
4. Generate Prisma Client, apply migrations and seed the local database:
   ```bash
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```
5. Enable PostgreSQL persistence in `apps/web/.env.local`:
   ```env
   PRISMA_PERSISTENCE=true
   ```
6. Start the application:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000.

For the legacy mock API adapter, use `npm run dev:mock --workspace=apps/web`. The default `npm run dev` starts the Next.js application only; its API is implemented by Next.js Route Handlers.

## Useful commands

```bash
npm run lint
npm run typecheck
npm run test
npm run test:db --workspace=apps/web
npm run build
```

The database integration tests require a migrated PostgreSQL 16 database and `DATABASE_URL`.

## Environment configuration

- `DATABASE_URL`: PostgreSQL connection string.
- `PRISMA_PERSISTENCE`: set to `true` only after migrations are applied. Production must use PostgreSQL persistence; do not deploy with the mock adapter.
- `REDIS_URL`: Redis connection string. Production rate limiting, OTP and reservation coordination require Redis.
- `AI_API_KEY`, `AI_CHAT_COMPLETIONS_URL`, `AI_MODEL`: optional OpenAI-compatible chat provider configuration for the restaurant discovery assistant.
- `LOYALTY_POINTS_PER_VISIT`: points credited after a table reservation is completed (default 10).
- SMS and payment provider variables are documented in the environment templates. Live provider credentials are not included in the repository.

Never commit `.env`, `.env.local`, provider credentials, tokens or production secrets.

## Restaurant booking upgrades

See [Restaurant Platform Upgrade Status](docs/RESTAURANT_PLATFORM_UPGRADE_STATUS.md) for implemented modules, API routes, migration order, current limitations and release gates.

## Production deployment

The production Compose topology, Nginx TLS reverse proxy, separate Prisma migration image, environment template, PostgreSQL backup/restore scripts and deployment runbook are provided here:

- [Production deployment and recovery runbook](docs/PRODUCTION_DEPLOYMENT.md)
- [API authorization matrix](docs/API_AUTHORIZATION_MATRIX.md)
- [Current staging hardening status and external release blockers](docs/STAGING_HARDENING_STATUS.md)
- `docker-compose.production.yml`
- `Dockerfile.migrate`
- `.env.production.example`
- `scripts/backup-postgres.sh`
- `scripts/restore-postgres.sh`

These are deployment assets, not evidence of a live deployment. Configure real provider credentials, origin certificates, DNS and off-host backups before public launch.

## Git workflow

- Do not push directly to `main`.
- Work on a focused feature branch and open a pull request.
- Review schema changes and migration order before merging.
- Do not deploy until CI, database migrations, provider tests and browser E2E checks pass.
