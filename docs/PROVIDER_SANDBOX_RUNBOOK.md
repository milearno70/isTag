# IS-TAG provider sandbox runbook

**Purpose:** validate provider adapters without touching real customer funds or sending unsolicited messages. Run only with provider-issued test credentials and test identities.

## Safety boundary

- Use a dedicated staging deployment and provider test/sandbox accounts.
- Never paste secrets into GitHub issues, commits, chat, screenshots or logs. Store them in the deployment secret manager.
- Do not run refund or SMS tests against live merchant credentials.
- Use a dedicated test customer, venue, reservation and verified test phone number. Record the provider environment and test transaction IDs.
- The repository's CI `PAYMENT_PROVIDER=sandbox` mode does not call a payment provider; it is not a provider sandbox test.

## Stripe Checkout and webhook

Configure staging only: `PAYMENT_PROVIDER=stripe`, Stripe test-mode `STRIPE_SECRET_KEY`, test-mode `STRIPE_WEBHOOK_SECRET`, and HTTPS `APP_URL`. Use the provider's test webhook forwarding or dashboard delivery to the staging payment webhook route.

Execute and record:
1. Create a reservation with a deposit and confirm a Checkout Session is created once.
2. Repeat the checkout request for the same reservation; confirm the stable idempotency key returns the same logical session.
3. Complete a successful test payment; verify the signed webhook, amount/currency, reservation association and persisted payment state.
4. Cancel checkout; verify no payment is marked PAID.
5. Send an invalid signature, stale timestamp and duplicate event; verify invalid events are rejected and duplicate valid events do not duplicate state transitions.
6. Simulate provider timeout/5xx; verify the reservation is not falsely marked paid and retry is safe.

## Stripe refund

Use a payment created in Stripe test mode. Trigger a partial refund and a full refund through the application admin workflow. Confirm provider refund ID, amount, currency, status and local refund record. Repeat the same request with the same idempotency key and confirm no duplicate refund. Deliver refund webhooks more than once and verify idempotent state transitions. Test pending, succeeded and failed outcomes where the provider test tooling supports them.

**Never issue a live refund as part of this runbook.** If the application has no supported admin refund path in the selected environment, record that as a release blocker rather than calling the provider manually.

## Epoint

The current adapter calls the Epoint request and get-status endpoints. Before a live merchant activation, obtain Epoint's official sandbox/test merchant instructions and credentials directly from Epoint. Confirm whether the account is sandbox or production; do not infer environment from credential shape.

Test AZN amount conversion, order ID association, redirect allow-list, signature validation, status verification, duplicate callbacks, wrong amount/currency, missing transaction ID and provider timeout. Compare the final amount and transaction identifier against the provider dashboard.

## Twilio SMS

The notification outbox supports Twilio Messaging (`SMS_PROVIDER=twilio`) and an HTTPS webhook adapter. Configure test account SID/auth token/from-number only in staging. The OTP Verify configuration is separate (`TWILIO_VERIFY_SERVICE_SID`); test OTP flows independently from notification outbox delivery.

Use only an owned/authorized test number. Verify:
- successful delivery and provider message SID;
- invalid destination/credentials (permanent failure);
- rate limit and transient 5xx (retry);
- network timeout and lease recovery;
- consent revoked before dispatch (delivery cancelled);
- duplicate worker execution and DEAD-letter replay audit.

SMS delivery is at-least-once. A provider may accept a message while the application loses the response; retries can create a duplicate. Do not claim exactly-once delivery.

## Evidence record

For each case capture: date/time UTC, staging build SHA, provider test/live mode, masked test identity, reservation ID, provider event/message/refund IDs, expected result, actual result, webhook response, application state and operator. Redact tokens, full phone numbers and payment details.

## Exit criteria

All success, cancellation, timeout, invalid-signature, duplicate-event and refund cases pass; no test used live customer funds; provider dashboards and application records reconcile; no secrets or personal data appear in logs. A provider sandbox test is complete only after this evidence is recorded by an operator with access to the provider account.
