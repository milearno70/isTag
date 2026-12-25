# Prisma ORM 7 migration

The repository uses Prisma ORM 7.10.1 with the PostgreSQL driver adapter. The npm override pins Prisma CLI's transitive `mysql2` dependency to patched version 3.25.0; CI verifies the resolved version because earlier Prisma 7.10.x releases pull an affected version.

## Runtime configuration

- `prisma/schema.prisma` declares the PostgreSQL provider and generates the client into `apps/web/src/generated/prisma`.
- `prisma.config.ts` owns the schema path, migrations directory, seed command, and `DATABASE_URL`.
- `apps/web/src/lib/prisma.ts` creates the shared application client with `PrismaPg`.
- Seed and Playwright E2E code use the same PostgreSQL driver adapter pattern.

## Commands

```bash
npm ci
npx prisma validate
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run lint
npm run typecheck
npm test
npm run test:db --workspace=apps/web
npm run build
```

Set `DATABASE_URL` before migration, seed, or integration-test commands. The production application must also set `PRISMA_PERSISTENCE=true`; production startup fails closed if either setting is missing.

## Validation

The Prisma 7 migration validation ran against PostgreSQL 16. The CI job successfully validated and generated the client, applied all existing migrations, seeded the isolated test database, ran lint/typecheck/unit tests, executed PostgreSQL integration tests, and built the production application.
