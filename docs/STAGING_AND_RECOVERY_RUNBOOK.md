# IS-TAG staging deployment and backup recovery runbook

## Staging isolation

Use a dedicated VPS/project, database, Redis instance, domain and provider test accounts. Staging must not share production database credentials, storage buckets, signing secrets or payment/SMS credentials. Keep PostgreSQL and Redis private; expose only HTTPS through the reverse proxy.

Required staging configuration is based on `.env.production.example`: `NODE_ENV=production`, `APP_URL=https://<staging-host>`, `PRISMA_PERSISTENCE=true`, PostgreSQL/Redis URLs, unique random `OTP_HMAC_SECRET` and `CRON_SECRET`, explicit test payment provider credentials, and test SMS credentials. Never use `PAYMENT_PROVIDER=sandbox` with `NODE_ENV=production`; the production guard intentionally rejects it. Use provider test-mode credentials with the selected adapter.

## Deployment sequence

1. Provision host, DNS and TLS; restrict SSH and firewall ingress.
2. Create a staging-only secret file outside the repository with permissions 600.
3. Verify Docker/Compose versions and pull the reviewed branch image or build the exact PR head.
4. Start PostgreSQL and Redis; confirm they are not publicly bound.
5. Run Prisma migrations using the migration service/command; do not run `migrate reset`.
6. Start the application and reverse proxy.
7. Verify `GET /api/health` and `GET /api/ready` return healthy responses.
8. Run `bash scripts/smoke-production.sh https://<staging-host>`.
9. Run customer, partner and admin journeys with synthetic accounts.
10. Trigger the GitHub Actions **Staging release gates** workflow with the staging HTTPS origin. Start with load test disabled; enable the conservative read-only test only after smoke checks pass.

The workflow rejects non-HTTPS, localhost and malformed origins. It is an operator-triggered staging check, not a deployment workflow.

## Backup configuration

Configure:
- `BACKUP_AGE_RECIPIENT` with an age public recipient; keep the matching private identity offline and separate from the VPS.
- `BACKUP_RCLONE_REMOTE` pointing to a protected off-host bucket/path with versioning/retention and restricted write credentials.
- `BACKUP_RETENTION_DAYS` according to the approved retention policy.

Run `scripts/backup-postgres.sh`. Verify the encrypted archive and checksum exist locally and in off-host storage. The backup script validates the custom-format archive and verifies the remote copy when rclone is configured. A successful upload is not proof of recoverability.

## Restore drill (non-production target only)

1. Provision a separate disposable PostgreSQL restore target. Never point this drill at production.
2. Download the encrypted archive and checksum from off-host storage.
3. Verify checksum before decryption.
4. Provide the offline age identity securely to the restore operator.
5. Restore into an isolated clone using the restore procedure or a temporary Compose environment. The repository's `scripts/restore-postgres.sh` is destructive to the configured database; do not run it until the environment is positively confirmed disposable.
6. Verify expected table counts, key constraints, migration state and representative reservation/payment/waitlist records.
7. Run app health/readiness and read-only smoke tests against the restored copy.
8. Record backup age (RPO), elapsed restore time (RTO), checksum, archive identifier, source commit and any data-integrity discrepancies.
9. Destroy the disposable target and temporary decrypted files securely.

## Evidence and go/no-go

Staging is accepted only when health/readiness, TLS, isolation, role-based smoke journeys, provider sandbox callbacks and rollback are recorded. Recovery is accepted only after an off-host archive has been restored to a separate database and application-level integrity checks pass. Record measured RPO/RTO; do not invent target values before the business owner approves them.

## Current execution status

Repository workflows and scripts are present, but this runbook does not claim a staging host, DNS zone, off-site bucket, provider credentials or restore drill exists. Those require operator-controlled infrastructure and credentials.
