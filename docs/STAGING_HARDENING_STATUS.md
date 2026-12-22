# IS-TAG staging hardening status

**Assessment date:** 2026-12-22  
**Baseline:** `main` at `8303ef07628cfb50b5738c5be76e7229af113b50`  
**Working branch:** `audit/staging-hardening-2026-12`  
**Decision:** CI-validated pre-staging source; staging and production are not verified.

## Baseline evidence

The following four GitHub Actions workflows completed successfully on PR head `13cd931774a58e32507f884b448692e4e76749a3` (before the latest backup fail-closed changes):

| Workflow | Run | Result |
|---|---:|---|
| Playwright E2E | [51012767194](https://github.com/milearno70/isTag/actions/runs/51012767194) | Success |
| Database integration checks (including `npm audit`, seed guards, migrations, DB tests, build and encrypted restore smoke test) | [51012766982](https://github.com/milearno70/isTag/actions/runs/51012766982) | Success |
| Restaurant Platform Validation | [51012767147](https://github.com/milearno70/isTag/actions/runs/51012767147) | Success |
| Production configuration validation (route authorization audit, Redis AOF recovery, Compose validation and image builds) | [51012767002](https://github.com/milearno70/isTag/actions/runs/51012767002) | Success |

The latest commit adds a stricter production backup preflight and a CI test for it; the workflow must rerun on the new PR head before that additional change is considered verified.

These runs cover disposable CI environments. The encrypted backup/restore job validates a temporary CI PostgreSQL database, not a production off-host archive. They are not evidence of provider delivery, live staging, production data, off-host recovery or an authorized restaurant pilot.

Merged baseline PRs include:
- #13: payment/refund/reservation integrity hardening and table reservation policy work.
- #15: demo credential hints hidden by default and sample ratings labelled as demo.
- #16: Privacy and Terms pages explicitly marked as legal drafts; production payment provider configuration defaults to Epoint.

## Changes in this branch

- The development seed now requires `ALLOW_DEMO_SEED=true` and rejects `NODE_ENV=production` even when the opt-in flag is set.
- The local `.env.example` defaults `ALLOW_DEMO_SEED=false`; developers must deliberately enable it for a disposable local database.
- Database CI sets the flag only for its disposable test database and includes negative checks for missing opt-in and production mode.
- Database CI runs `npm audit --audit-level=high` after `npm ci`. The first branch run found three high-severity instances of GHSA-ggr8-5vv4-36mx through Prisma 6.19.3 → `@prisma/config` → `deepmerge-ts@7.1.5`.
- A root npm override resolves the vulnerable transitive package to `deepmerge-ts@8.0.2` while keeping Prisma 6.19.3. This is a temporary cross-major transitive override, not a Prisma 7 migration. On PR head `13cd931774a58e32507f884b448692e4e76749a3`, the database workflow's npm audit, Prisma validation/generation, migrations, seed guards, SQL integrity/concurrency, lint, typecheck, unit/DB integration, production build and encrypted backup/restore smoke test all passed.
- Prisma 7 has not been introduced. If a future upgrade is needed, it must be isolated in a separate migration PR.
- The current Firebase dependency declares Node.js `>=24.12.0`; CI and both production Docker images now use Node.js 24, avoiding the prior Node 22 `EBADENGINE` warnings.

## Security and data-isolation notes

- Production Prisma persistence fails closed unless `DATABASE_URL` and `PRISMA_PERSISTENCE=true` are configured.
- Production Compose keeps PostgreSQL and Redis on an internal Docker network with no published host ports; only Nginx publishes 80/443. This is a repository configuration, not a verified host firewall.
- The production backup script now fails before creating an archive unless both age encryption and off-host rclone storage are configured. Its new CI negative test still needs to pass on the latest PR head.
- The demo seed is blocked in production and requires an explicit opt-in in local/CI environments.
- Sample catalogue ratings remain labelled as demo until replaced by verified review-derived data.
- Source-level authorization controls and selected customer/partner/admin E2E tests exist. They do not replace a full human route-by-route tenant review or penetration test.

## External blockers (not executable from repository-only access)

| Area | Status | Evidence required to close |
|---|---|---|
| Staging infrastructure | Not provisioned/verified | Owner-supplied VPS, staging domain, DNS/Cloudflare, TLS and restricted firewall; successful external health/readiness and role smoke tests. |
| SMS | Not externally tested | Select the provider, provide protected test credentials and deliver/verify OTP to an authorized Azerbaijan test number. |
| Epoint | Not externally tested | Merchant sandbox credentials and callback setup; success, decline, invalid signature, duplicate callback and status reconciliation. |
| Refunds | Epoint remains manual | Merchant-confirmed refund procedure and reconciliation evidence; do not label an Epoint refund complete merely because a request is stored. |
| Backup recovery | CI-only restore evidence | Configure off-host encrypted storage, restore an actual off-host archive to a separate disposable host/database, run integrity and application smoke tests, record RPO/RTO. |
| Legal | Draft only | Supply operator legal name/contact email and approved cancellation/refund rules; qualified Azerbaijani legal review before removing draft labels. |
| UX/accessibility | Partial automated coverage | Physical iOS/Android, Safari/Firefox, keyboard, screen-reader and WCAG 2.2 AA review. |
| Pilot | Not run | At least one consenting restaurant, named operator, supervised reservation/check-in/cancellation/payment/refund scenarios and documented feedback. |

## Release decision

- **Demo:** not independently signed off in a live demonstration environment.
- **Staging:** not ready; no staging origin or deployment evidence was supplied.
- **Production:** not ready; critical external financial, legal, security and operational acceptance gates remain open.

Do not deploy with real customer funds or claim production readiness until the external gates above are evidenced and signed off. No production credentials, real customer data, provider transactions or infrastructure changes were used in this repository-only work.
