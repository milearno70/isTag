# IS-TAG production deployment runbook

This guide prepares a single-VPS deployment. It does not claim that a VPS, domain, provider account, Cloudflare zone or production secret has been provisioned.

## Topology

- Cloudflare provides authoritative DNS, proxying and edge protection.
- Nginx terminates HTTPS on the VPS and reverse-proxies to the Next.js standalone app.
- Next.js serves the web UI and API routes.
- PostgreSQL and Redis are on a private Docker network and have no published host ports.
- A separate one-off migration image runs Prisma migrations.
- PostgreSQL backups are written to a restricted local directory and must be copied to encrypted off-host storage.

## Prerequisites

- Ubuntu Server LTS VPS with Docker Engine and the Docker Compose plugin.
- A domain and access to its DNS zone.
- Cloudflare zone configured for the domain.
- Stripe or Epoint merchant account and webhook configuration.
- Twilio Verify or another supported live SMS provider.
- A Cloudflare Origin Certificate (or another valid origin certificate) and private key.
- SSH access restricted to trusted administrator IP addresses.

Do not deploy with sandbox payment/SMS providers, demo accounts, mock persistence or placeholder secrets.

## 1. Prepare the host

1. Update Ubuntu and install Docker Engine plus the Compose plugin from the official Docker repository.
2. Create a dedicated deployment directory and clone the repository.
3. Configure the host firewall to allow SSH only from trusted IPs and public TCP 80/443. Do not open 3000, 5432 or 6379.
4. Create certificate and backup directories:

   ```bash
   mkdir -p infra/certs backups
   chmod 700 backups
   ```

5. Place the origin certificate at `infra/certs/fullchain.pem` and its private key at `infra/certs/privkey.pem`. Restrict the private key to root.

## 2. Configure production secrets

1. Copy `.env.production.example` to `.env.production`.
2. Set unique, cryptographically random values for `POSTGRES_PASSWORD`, `OTP_HMAC_SECRET` and `CRON_SECRET`. The latter two must be at least 32 bytes.
3. Set `DATABASE_URL` to the internal hostname `postgres`, using a URL-encoded database password.
4. Set `APP_URL` to the final HTTPS origin.
5. Configure live payment and OTP provider credentials. Never put credentials in Git or in frontend `NEXT_PUBLIC_*` variables.
6. Configure outbound transactional notifications separately with `SMS_NOTIFICATION_PROVIDER=twilio` plus `TWILIO_SENDER_ID` (preferred for Azerbaijan) or legacy `TWILIO_FROM_NUMBER`, or `SMS_NOTIFICATION_PROVIDER=webhook` plus the HTTPS webhook URL/token. Twilio Verify is OTP-only and does not send booking notification messages. For Azerbaijan, enable the destination in both Messaging and Verify Geo Permissions, use a branded alphanumeric sender ID (numeric sender IDs are not supported for Azercell), and test OTP/notification delivery to authorized local SIMs. Two-way SMS is not supported, so opt-out must remain available in the account UI.
7. Set `PRISMA_PERSISTENCE=true`, `PAYMENT_PROVIDER`, `SMS_PROVIDER` and `SMS_NOTIFICATION_PROVIDER` to the selected live providers.
7. Quote shell-sensitive values in `.env.production` so the backup scripts can safely source the file.
8. Lock down the file:

   ```bash
   chmod 600 .env.production
   ```

The app's `/api/ready` endpoint deliberately returns 503 until PostgreSQL, Redis, live provider configuration, HTTPS APP_URL, CRON_SECRET and OTP configuration are valid.

## 3. Validate Compose and build images

```bash
docker compose --env-file .env.production -f docker-compose.production.yml config
docker compose --env-file .env.production -f docker-compose.production.yml build app migrate
```

Review the rendered configuration locally before applying it. Never paste the rendered output into public logs because it contains interpolated secrets.

## 4. Start data services and apply migrations

```bash
docker compose --env-file .env.production -f docker-compose.production.yml up -d postgres redis
docker compose --env-file .env.production -f docker-compose.production.yml --profile tools run --rm migrate
```

Check migration output and confirm the database is healthy before starting the app. Migrations must be additive and reviewed; do not run `prisma migrate reset` against production.

## 5. Start the application and proxy

```bash
docker compose --env-file .env.production -f docker-compose.production.yml up -d app nginx
docker compose --env-file .env.production -f docker-compose.production.yml ps
curl --fail https://YOUR_DOMAIN/api/health
curl --fail https://YOUR_DOMAIN/api/ready
```

The readiness endpoint will not return 200 until live provider secrets and all required dependencies are configured. Do not bypass this check to force a launch.

## 6. Configure Cloudflare

1. Add the domain to Cloudflare and set the registrar nameservers to the assigned Cloudflare nameservers.
2. Create proxied A records for the apex and `www` hostnames pointing to the VPS public IP. Use a CNAME for `www` if it should alias the apex.
3. Set SSL/TLS encryption mode to **Full (strict)**.
4. Enable Always Use HTTPS and review WAF/rate-limiting rules for authentication, OTP and payment endpoints.
5. Keep origin ports 80/443 open for Cloudflare traffic; restrict SSH separately.
6. Verify DNS, certificate hostname coverage and origin reachability before launch.

Do not enable HSTS preload until the domain, subdomains and HTTPS configuration have been verified.

## 7. Scheduled booking maintenance

The booking-maintenance GitHub Actions workflow calls `/api/v1/internal/maintenance` every 15 minutes when `ISTAG_CRON_URL` and `CRON_SECRET` repository secrets are configured. Set `ISTAG_CRON_URL` to the production origin and use the exact same high-entropy `CRON_SECRET` as the app. Confirm workflow execution and alert on repeated failures. Alternatively, use a host scheduler with the same authenticated endpoint; do not run both schedules without checking idempotency and operational impact.

## 8. Backups and recovery

### Configure encryption and off-site storage

1. Install `age` and `rclone` on the backup host. Configure an `rclone` remote for a separate object-storage account/bucket, with least-privilege write/read permissions and provider-side retention/versioning.
2. Generate the age identity on a trusted offline machine, not on the production VPS:

   ```bash
   age-keygen -o istag-backup-identity.txt
   age-keygen -y istag-backup-identity.txt
   ```

3. Keep `istag-backup-identity.txt` offline in at least two controlled recovery locations. Put only the public `age1...` recipient in `.env.production`.
4. Configure `BACKUP_AGE_RECIPIENT` and `BACKUP_RCLONE_REMOTE` in `.env.production`. Configure rclone credentials through its protected config/secret mechanism; restrict that file to the deployment user.
5. Keep `BACKUP_AGE_IDENTITY_FILE` empty on the production VPS. Supply the private identity only on an isolated restore machine when decrypting a backup.

### Create and verify a backup

```bash
bash scripts/backup-postgres.sh
```

With both settings configured, the script creates a custom-format PostgreSQL dump, validates it with `pg_restore --list`, encrypts it with age, deletes the temporary plaintext dump, writes a SHA-256 checksum, uploads the encrypted archive and checksum with rclone, and verifies the copied objects. The local retention policy applies to local artifacts; configure independent object-storage lifecycle retention and versioning. The backup script fails closed before creating an archive unless both `BACKUP_AGE_RECIPIENT` and `BACKUP_RCLONE_REMOTE` are configured and the `age` and `rclone` executables are available. It never intentionally leaves a plaintext or local-only backup as a successful result.

### Restore an encrypted backup

First download the archive and its checksum from the remote into an isolated recovery host:

```bash
rclone copyto s3-archive:istag-production/backups/istag-YYYYMMDDTHHMMSSZ.dump.age ./istag-restore.dump.age
rclone copyto s3-archive:istag-production/backups/istag-YYYYMMDDTHHMMSSZ.dump.age.sha256 ./istag-restore.dump.age.sha256
```

Set `BACKUP_AGE_IDENTITY_FILE` to the offline identity file on the recovery host, then run the destructive restore only against a dedicated recovery database:

```bash
CONFIRM_RESTORE=I_UNDERSTAND_THIS_OVERWRITES_DATABASE \
  BACKUP_AGE_IDENTITY_FILE=./istag-backup-identity.txt \
  bash scripts/restore-postgres.sh ./istag-restore.dump.age
```

The restore script verifies the checksum, decrypts to a temporary file, validates the PostgreSQL archive before stopping the app, and removes the temporary plaintext on exit. Do not run it against production until the isolated recovery drill and post-restore smoke tests have passed.

Redis contains transient OTP/session/rate-limit state. Its production volume uses AOF with `appendfsync everysec`; after a Redis restore/restart, verify Redis health and application readiness, and invalidate/re-authenticate sessions if the Redis dataset is lost. CI includes an AOF container-restart smoke test; that does not replace a production-volume recovery drill.

## 9. Release checklist

- [ ] Main branch CI is green for the release commit.
- [ ] Playwright customer, partner and admin E2E suites pass.
- [ ] Partner/admin tenant-boundary and IDOR tests pass.
- [ ] API method authorization matrix static audit passes; runtime tests cover cross-tenant and role denials.
- [ ] Payment provider sandbox checkout, signature rejection, replay and refund tests pass.
- [ ] Live SMS verification is confirmed with provider test numbers.
- [ ] Database migration has been applied and verified.
- [ ] `/api/health` returns 200 and `/api/ready` returns 200.
- [ ] Cloudflare Full (strict), HTTPS and origin certificate are verified.
- [ ] PostgreSQL backup is age-encrypted, copied off-host, checksum-verified and a restore drill has passed.
- [ ] Redis AOF recovery smoke test and production-volume recovery drill have passed.
- [ ] Monitoring, error reporting, alert recipients and incident contacts are configured.
- [ ] Customer-facing cancellation/refund terms and privacy/legal disclosures are approved.
- [ ] Production smoke tests pass on desktop and mobile.

## Operational notes

- PostgreSQL and Redis are intentionally not published to the host.
- Do not expose the Next.js port 3000 publicly; Nginx is the only public application entry point.
- Do not store backups only on the same VPS.
- Do not commit `.env.production`, certificates, provider credentials, session cookies or backup files.
- This single-VPS topology is a starting point, not high availability. Plan separate managed database/cache, object storage and a second application instance as load and recovery requirements grow.


## 10. Rollback and release recovery

1. Before each release, record the currently deployed Git commit/image tag and confirm that a recent encrypted PostgreSQL backup is available off-host.
2. Deploy an immutable image built from the reviewed release commit; do not rely on a mutable `latest` tag.
3. If the application release fails, stop the rollout and redeploy the previously recorded application image/commit. Keep PostgreSQL and Redis data volumes intact.
4. Do not automatically roll back database migrations. Migrations must be backward-compatible with the previous application version. Prefer a forward-fix migration; restore a database backup only under an approved recovery procedure after assessing data loss and downtime.
5. Verify `/api/health`, `/api/ready`, customer booking, partner access and payment callback status after rollback. Check logs and the monitoring incident before closing it.
6. Record the cause, affected release, recovery time and any data reconciliation required. Rehearse this procedure in staging before public launch.
