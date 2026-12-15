# IS-TAG deployment guide

## Local development

```bash
npm install
npm run dev
```

The workspace command runs the Next application from `apps/web` on port 3000. With no `API_URL`, the frontend uses the deterministic local store. Copy `.env.example` to a local env file only when configuring external providers; never commit secrets.

## Verification

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Managed Preview

The managed project runs `npm run dev --workspace=apps/web` on port 3000. `apps/web/public/manus-routes.json` lists all non-API pages for route discovery.

## Production prerequisites

- A durable database and migration runner (target: PostgreSQL + Prisma).
- Firebase/Firestore credentials only if the Firestore adapter is selected.
- SMS provider credentials for live OTP delivery.
- Epoint or Stripe credentials plus signed webhook configuration for live deposits.
- Secure runtime environment variables for provider secrets.

## Safe defaults

The application reports demo/unconfigured provider modes and does not claim a real payment or SMS succeeded. Database credentials are not committed, and PostgreSQL must remain private behind the application service.
