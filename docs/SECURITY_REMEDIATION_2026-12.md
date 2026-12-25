# IS-TAG security remediation notes

This document records the code-level fixes applied from the 22 December 2026 review and the production setup they depend on.

## Applied

- OTP request and verification now derive the rate-limit IP from `X-Real-IP`. The production Nginx virtual host overwrites this header with Nginx's connection address, so the application no longer depends on a Cloudflare-only header or collapses all missing-header requests into the same `unknown` bucket. Keep the Next.js app container private to the Docker network; do not publish port 3000 directly.
- The production Compose app now receives `SMS_NOTIFICATION_PROVIDER` and `TWILIO_SENDER_ID`, in addition to the existing SMS credentials. These are separate from the OTP provider configuration.
- Stripe `checkout.session.async_payment_succeeded` is now handled as a successful payment when Stripe reports `payment_status=paid`. A regression test covers the delayed-success event.
- The hardcoded personal admin email was removed from the Firestore client role bootstrap and from Firestore authorization. Admin access now requires a trusted Firebase custom claim (`admin: true`) or an existing `admins/{uid}` record.
- Firestore reservation reads are scoped to the owner, an admin, or a partner whose verified token contains the matching `venueId`. Customer-side reservation updates can no longer move a HELD reservation to CONFIRMED. Hall-block creation and venue-menu writes also require a venue-scoped partner claim.

## Required Firebase provisioning

The application must provision privileged Firebase claims from a trusted server-side Admin SDK process. Never let a browser/client set these claims.

- For an administrator, set the Firebase custom claim `admin: true`, or create the corresponding `admins/{uid}` record through the Admin SDK.
- For a partner, set the custom claim `venueId: "<the exact venue document ID>"` and ensure `users/{uid}.role` is `PARTNER`.
- After changing claims, the user must refresh their Firebase ID token (sign out/in or force token refresh) before the new Firestore rules take effect.

Example server-side provisioning (run only in a protected administrative environment):

```ts
await getAuth().setCustomUserClaims(uid, { admin: true });
// For a venue partner instead:
await getAuth().setCustomUserClaims(uid, { venueId });
```

Do not set both claims unless the user genuinely needs both privileges. Admin custom claims should be granted only through an audited operator process.

## Remaining verification before production

- Run the full web lint, typecheck, unit tests, production build, Firestore Rules Emulator tests, PostgreSQL integration tests, and Playwright E2E suite against the final commit.
- Verify delayed Stripe payment with a real Stripe test-mode asynchronous payment method and confirm the booking/payment reconciliation behavior.
- Confirm the deployed Nginx topology is the only ingress to the app container and that the app container has no published host port.
- Verify SMS delivery in the Twilio account for Azerbaijan, including sender-ID and destination permissions.
- The review's maintainability recommendations (splitting the four 1,000+ line components/repository module) and Prisma 7 config migration remain separate refactoring work. The repository currently pins Prisma 6.19.x; upgrading major versions without running migrations and database integration tests would be unsafe.
