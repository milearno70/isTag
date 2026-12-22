# IS-TAG notification delivery

## Delivery model

- In-app notifications remain the source of truth and are committed with the business transaction.
- A PostgreSQL trigger inserts an SMS outbox row in the same transaction only when the recipient has a verified phone number and an explicit SMS opt-in.
- SMS delivery is asynchronous. The secured internal maintenance endpoint claims a bounded batch using `FOR UPDATE SKIP LOCKED`, marks each row PROCESSING and uses a five-minute lease.
- Transient failures (network errors/timeouts, HTTP 408/425/429 and 5xx) are retried with exponential backoff (30 seconds, 1, 2, 4 and 8 minutes; capped at one hour). Permanent provider 4xx responses are moved directly to DEAD for operator inspection; 429 and other explicitly transient statuses remain retryable. Jobs become DEAD after five failed transient attempts.
- Stale PROCESSING rows are reclaimed after the five-minute lease expires. Every completion/failure update is fenced by the exact lease timestamp returned at claim time, so an older worker cannot overwrite a newer worker's state after reclamation. Rows that exhaust all attempts are moved to DEAD for operator inspection.
- The webhook adapter sends the delivery ID as `Idempotency-Key`; webhook receivers should deduplicate on that value.

## Customer consent

Authenticated customer endpoint:

- `GET /api/v1/notifications/preferences`
- `PATCH /api/v1/notifications/preferences` with `{ "smsEnabled": true }` to opt in.
- `PATCH /api/v1/notifications/preferences` with `{ "smsEnabled": false }` to opt out.

Opt-in requires a verified phone number. The preference stores the current consent time and source. Repeated opt-in requests preserve the original grant timestamp; a new timestamp is recorded only after a fresh grant following revocation. Every state transition writes a `GRANTED` or `REVOKED` event to `notification_consent_audits` in the same transaction as the preference update. Opting out suppresses future SMS outbox rows and atomically cancels that user's PENDING SMS deliveries. The worker rechecks verified-phone state and current SMS consent in PostgreSQL when claiming jobs; pending or expired-lease jobs that no longer qualify—including missing preference records—are cancelled instead of sent. A delivery already actively in PROCESSING may have reached the provider and cannot be reliably recalled. In-app notifications are unaffected. A production UX should clearly explain message purpose, frequency, carrier charges and how to opt out.

## Provider configuration

OTP verification and outbound transactional notifications are separate capabilities. Configure both before enabling SMS opt-in for real customers.

### OTP verification provider

- **Twilio Verify:** set `SMS_PROVIDER=twilio_verify`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID`. This provider sends and verifies one-time authentication codes only; it cannot send arbitrary booking notifications.
- **Direct Twilio SMS OTP:** set `SMS_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` and a stable `OTP_HMAC_SECRET` of at least 32 bytes.
- **HTTPS webhook OTP adapter:** set `SMS_PROVIDER=webhook`, `SMS_WEBHOOK_URL` (HTTPS only), `SMS_WEBHOOK_TOKEN` and a stable `OTP_HMAC_SECRET`.

### Transactional notification delivery provider

Set `SMS_NOTIFICATION_PROVIDER=twilio` with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_SENDER_ID` (preferred) or the backwards-compatible `TWILIO_FROM_NUMBER`, or set `SMS_NOTIFICATION_PROVIDER=webhook` with `SMS_WEBHOOK_URL` (HTTPS only) and `SMS_WEBHOOK_TOKEN`. The outbound provider may share the Twilio account with OTP verification, but it must be configured independently. If the variable is omitted, legacy `SMS_PROVIDER=twilio` or `SMS_PROVIDER=webhook` is reused; `twilio_verify` is never treated as an outbound sender.

### Azerbaijan-specific Twilio requirements

Twilio's current Azerbaijan SMS guidelines state that two-way SMS is not supported, alphanumeric sender IDs are supported, and numeric sender IDs are not supported for Azercell. Prefer a branded alphanumeric sender ID for outbound messages; do not rely on customers replying STOP/HELP because inbound two-way SMS is unavailable. Keep opt-out in the authenticated account settings UI. Before enabling production traffic, enable Azerbaijan in Twilio Messaging Geo Permissions and Verify Geo Permissions, confirm the chosen sender identity with Twilio, and run delivery tests against authorized test SIMs on the target Azerbaijani mobile networks. Twilio's published Azerbaijan outbound rate is shown as USD 0.411 per SMS segment (pricing page current as of November 2026); verify the live console price and carrier fees before budgeting. See [Azerbaijan SMS guidelines](https://www.twilio.com/en-us/guidelines/az/sms), [Verify country deliverability](https://www.twilio.com/docs/verify/verify-countries-and-regions-deliverability), and [Azerbaijan SMS pricing](https://www.twilio.com/en-us/sms/pricing/az).

The webhook receiver gets JSON containing `deliveryId`, `notificationId`, `to`, `title`, `body` and `channel`. Return a 2xx response and, optionally, a JSON `messageId`.

The production readiness endpoint returns 503 until a live outbound notification provider is configured. If the provider is unset, disabled or unsupported, the worker does not claim rows and queued deliveries remain PENDING. No external SMS is sent in CI unless a provider is explicitly configured.

## Operational notes and limitations

- Delivery is at-least-once, not exactly-once. A process can crash after a provider accepts a message but before the database records DELIVERED. The webhook adapter can avoid duplicates by honoring the supplied idempotency key; Twilio's basic Messages API does not provide an equivalent end-to-end guarantee in this implementation.
- Monitor PENDING age, PROCESSING lease age, DEAD count, provider error rates and delivery latency. DEAD rows need an operator workflow for inspection and controlled replay; automatic replay is intentionally not exposed publicly.
- SMS consent is opt-in by default. Existing users are not silently subscribed.
- Email is intentionally not enabled yet: the current User model has no verified email identity or email-consent record. Add those before introducing email delivery.
- No real provider credentials are included in the repository. Provider integration must be validated in a sandbox/test account before a production launch.
- Maintenance currently dispatches up to 10 SMS deliveries per run, with at most five provider requests in flight at once. Production scheduling frequency and throughput should be sized against provider quotas and the expected notification rate.

## Admin monitoring and controlled replay

Admin-only endpoints:

- `GET /api/v1/admin/notification-deliveries?status=DEAD&page=1&pageSize=25` returns a paginated queue, status counters, masked recipients and the three most recent replay audit events.
- `POST /api/v1/admin/notification-deliveries/{deliveryId}/retry` can requeue a `DEAD` SMS delivery only. It requires a 10-300 character operator reason and `acknowledgePossibleDuplicate: true`.
- Every replay writes an append-only `notification_delivery_audits` row in the same transaction as the state reset. Consent transitions are separately recorded in `notification_consent_audits`; the API does not expose a user-editable history. The audit captures the operator, reason, prior status, attempt count and prior error.
- Replayed deliveries return to `PENDING` with the attempt counter reset. Other statuses, including `CANCELLED`, cannot be replayed through this endpoint.
- The admin dashboard shows queue counts, masked recipients, recent provider errors and a replay action for `DEAD` rows.

Manual replay is an at-least-once operation. A provider may have accepted an SMS before a timeout or lost response; a replay can therefore send a duplicate. The endpoint forces an explicit operator acknowledgement and reason. This does not provide exactly-once delivery.


## Customer consent controls

Customers can review and change SMS consent from Profile → Account Settings. The switch is disabled until the account phone number is verified. The UI describes the service-message categories, excludes marketing messages, explains potential carrier charges and clarifies that opt-out cancels queued messages but cannot recall messages already handed to a provider. The preferences endpoint returns phone-verification state so the UI does not rely on client-side assumptions.


## Automated worker regression coverage

The worker unit suite covers provider misconfiguration, successful delivery, transient provider failure, timeout retry, permanent 4xx dead-lettering, 429 retry, fifth-attempt dead-lettering, expired PROCESSING lease reclamation and stale-worker fencing. The PostgreSQL integration suite additionally verifies consent grant/revoke audit events and runs two real-database worker races: simultaneous workers competing for one pending delivery, and a delayed old worker completing after its lease has been reclaimed by a second worker. Provider HTTP remains mocked in these DB tests; they do not replace a live provider sandbox test. CI must pass on the latest PR head before these cases are considered verified.
