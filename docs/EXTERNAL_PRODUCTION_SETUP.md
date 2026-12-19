# External production setup and verification

This runbook distinguishes repository tests from checks that require provider accounts, credentials or a live environment. Never put secrets in Git, pull requests, issues or chat.

## Payment sandbox

The code supports Stripe and Epoint. Existing automated tests cover signature validation, webhook freshness, checkout/refund request construction, refund idempotency and Epoint callback parsing. These tests do not prove a real provider transaction.

For Stripe staging:
1. Use the Stripe dashboard in test mode and store the test secret key as STRIPE_SECRET_KEY in the staging environment.
2. Register https://STAGING_HOST/api/v1/payments/webhook as a webhook endpoint.
3. Subscribe to checkout completion and asynchronous payment-failure events; store the endpoint signing secret as STRIPE_WEBHOOK_SECRET.
4. Set PAYMENT_PROVIDER=stripe. Never use a live key in staging.
5. Create a test reservation, complete a test checkout with a Stripe test card, and verify the signed webhook marks only that reservation paid.
6. Test a declined payment, duplicate webhook, invalid signature and refund. Confirm provider transaction IDs and refund idempotency in PostgreSQL.

For Epoint, obtain merchant-specific test credentials and callback instructions directly from Epoint. Do not assume production credentials are sandbox credentials. Verify success, failure, invalid signature, duplicate callback and refund in the merchant portal. If Epoint has not provided a test environment, keep this release gate open rather than transacting real customer funds.

## SMS verification

Supported adapters are Twilio Verify, Twilio Programmable SMS and a signed HTTPS webhook.

For Twilio Verify, create a Verify Service, configure allowed destination countries and fraud controls, then set SMS_PROVIDER=twilio_verify, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID in staging. Send a verification request to an authorized test number and verify it through the application. Test invalid codes, expiry, resend throttling, lockout and provider outage behavior. Confirm sender, country permissions, billing and regulatory requirements before enabling Azerbaijan destinations.

For Twilio Programmable SMS, set SMS_PROVIDER=twilio, TWILIO_FROM_NUMBER and a stable OTP_HMAC_SECRET of at least 32 bytes. Verify delivery on an authorized test handset. Do not use a person's number without consent.

## Backup encryption and off-site storage

1. Install age and rclone on the backup host.
2. Generate the age identity on a trusted offline machine. Keep the private identity in two controlled recovery locations; configure only the public recipient on the server.
3. Configure an rclone remote to a separate object-storage account with least-privilege access, versioning and retention.
4. Set BACKUP_AGE_RECIPIENT and BACKUP_RCLONE_REMOTE in the protected production environment. Do not put the private age identity on the production VPS.
5. Run scripts/backup-postgres.sh and verify the encrypted archive and checksum exist both locally and remotely.
6. On a separate recovery host, download the archive and checksum, decrypt with the private identity, restore to a disposable PostgreSQL database and run integrity and application smoke checks.
7. Record restore duration and recovered data timestamp. Repeat periodically.

The CI age round-trip does not prove the real production database can be restored. A real restore drill remains mandatory.

## Domain, VPS, Cloudflare and HTTPS

1. The project owner selects and purchases a domain and Ubuntu LTS VPS. No purchase is performed by this repository.
2. Add the domain to Cloudflare and set the registrar nameservers to the assigned Cloudflare nameservers.
3. Create proxied apex and www DNS records pointing to the VPS public IPv4 address.
4. Install Docker Engine and Compose, clone the release commit, configure .env.production and origin certificate files, and follow PRODUCTION_DEPLOYMENT.md.
5. Allow only SSH from trusted IPs and public ports 80/443. PostgreSQL, Redis and application port 3000 must not be publicly exposed.
6. Set Cloudflare SSL/TLS to Full (strict), verify certificate hostnames, redirects, health and readiness.
7. Run the production smoke script and verify customer, partner, admin, payment and OTP flows before launch.

## Monitoring, alerting and load testing

### GitHub uptime alerts
After deployment, add the repository Actions secret ISTAG_PRODUCTION_URL containing only the HTTPS origin, such as https://app.example.com. Enable Actions and issue creation permissions. The Production uptime monitoring workflow probes /api/health and /api/ready every five minutes, opens one incident issue on failure and closes it after recovery. Configure repository watchers/notifications so an administrator receives alerts.

This is basic uptime monitoring, not full APM. Add an external error tracker such as Sentry and an uptime provider with email/Telegram/Slack alert routing before production launch. Keep DSNs and tokens in protected environment secrets and scrub personal data from events.

### Staging smoke and load test
1. Deploy a dedicated staging environment with production-equivalent infrastructure and test provider credentials.
2. Run the Staging release gates workflow manually and provide the staging HTTPS origin.
3. First run health/readiness smoke checks. Only after they pass, optionally run the conservative read-only k6 test (1 to 10 virtual users for approximately two minutes).
4. Do not run this load test against production or third-party sites. Increase concurrency only after capacity planning and an agreed maintenance window.

## Release acceptance record

- [ ] Stripe or Epoint merchant sandbox transaction and refund verified.
- [ ] Duplicate and invalid payment callbacks rejected safely.
- [ ] OTP delivered to an authorized Azerbaijan test number; failure and lockout cases verified.
- [ ] Encrypted PostgreSQL backup copied off-host and checksum verified.
- [ ] Restore completed on a separate database and application smoke checks passed.
- [ ] Domain, Cloudflare DNS, Full (strict) TLS and firewall verified.
- [ ] Health and readiness pass from outside the VPS.
- [ ] Monitoring incident alert and recovery verified.
- [ ] Staging k6 baseline completed and thresholds reviewed.
- [ ] Legal, privacy, refund and cancellation disclosures approved.
