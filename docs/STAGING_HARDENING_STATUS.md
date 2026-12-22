# IS-TAG staging hardening status

**Assessment date:** 2026-12-22  
**Baseline:** `main` at `8303ef07628cfb50b5738c5be76e7229af113b50`  
**Working branch:** `audit/staging-hardening-2026-12`  
**Decision:** CI-validated pre-staging source; staging and production are not verified.

## Baseline evidence

The following four GitHub Actions workflows completed successfully on baseline commit `8303ef07628cfb50b5738c5be76e7229af113b50`:

| Workflow | Run | Result |
|---|---:|---|
| Playwright E2E | [51003869515](https://github.com/milearno70/isTag/actions/runs/51003869515) | Success |
| Database integration checks | [51003869590](https://github.com/milearno70/isTag/actions/runs/51003869590) | Success |
| Restaurant Platform Validation | [51003869351](https://github.com/milearno70/isTag/actions/runs/51003869351) | Success |
| Production configuration validation | [51003869494](https://github.com/milearno70/isTag/actions/runs/51003869494) | Success |

These runs cover disposable CI environments. They are not evidence of provider delivery, live staging, production data, off-host recovery or an authorized restaurant pilot.

Merged baseline PRs include:
- #13: payment/refund/reservation integrity hardening and table reservation policy work.
- #15: demo credential hints hidden by default and sample ratings labelled as demo.
- #16: Privacy and Terms pages explicitly marked as legal drafts; production payment provider configuration defaults to Epoint.

## Changes in this branch

- The development seed now requires `ALLOW_DEMO_SEED=true` and rejects `NODE_ENV=production` even when the opt-in flag is set.
- The local `.env.example` documents the explicit local-only opt-in.
- Database CI sets the flag only for its disposable test database and includes negative checks for missing opt-in and production mode.
- Database CI runs `npm audit --audit-level=high` after `npm ci`. The first branch run found three high-severity instances of GHSA-ggr8-5vv4-36mx through Prisma 6.19.3 → `@prisma/config` → `deepmerge-ts@7.1.5`.
- A root npm override now resolves the vulnerable transitive package to `deepmerge-ts@8.0.2`, the patched release, while keeping Prisma 6.19.3. This is a temporary cross-major transitive override, not a Prisma 7 migration. The latest branch CI must verify npm audit, Prisma validation/generation, migrations, seed, tests and production build before the remediation is considered accepted.
- Prisma 7 has not been introduced. If a future upgrade is needed, it must be isolated in a separate migration PR.
- The current Firebase dependency declares Node.js `>=24.12.0`; CI and both production Docker images now use Node.js 24, avoiding the prior Node 22 `EBADENGINE` warnings.

## Security and data-isolation notes

- Production Prisma persistence fails closed unless `DATABASE_URL` and `PRISMA_PERSISTENCE=true` are configured.
- Production Compose keeps PostgreSQL and Redis on the private Docker network; this is a repository configuration, not a verified host firewall.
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
