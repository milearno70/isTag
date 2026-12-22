# IS-TAG final release review checklist

**Current release posture: NOT PRODUCTION READY.** Passing CI is necessary, not sufficient.

## 1. Source and CI

- [x] PR #13 branch has four successful CI workflows on head `1a6c77cd66375bcd7b1cc63f64c9b3023b093ce0`.
- [ ] Review all PR changes and resolve outstanding comments.
- [ ] Confirm branch is current with main and re-run CI after any rebase.
- [ ] Verify production build and migration plan against staging.
- [ ] Obtain explicit maintainer approval before merging; no automatic merge.

## 2. Provider verification

- [ ] Stripe test Checkout, webhook signature/replay, cancellation and refund lifecycle.
- [ ] Epoint merchant test request, status check and callback verification.
- [ ] Twilio OTP and SMS notification outbox tests using authorized test numbers.
- [ ] Reconcile provider event/transaction IDs with database records.
- [ ] Confirm no test used live credentials or real customer funds.

## 3. Infrastructure and recovery

- [ ] Dedicated HTTPS staging environment and DNS/TLS verified.
- [ ] PostgreSQL/Redis private; firewall, proxy and secrets reviewed.
- [ ] Migrations and staging smoke tests passed.
- [ ] Off-host encrypted backup configured and checksum verified.
- [ ] Restore off-host backup to separate disposable database.
- [ ] Record measured RPO/RTO and post-restore application checks.
- [ ] Monitoring, alert routing, log retention and incident ownership configured.

## 4. UX and accessibility

- [ ] 320px, 375px, 430px, 768px and desktop responsive matrix passed.
- [ ] Keyboard-only critical journeys passed.
- [ ] NVDA/VoiceOver/TalkBack representative journeys passed.
- [ ] WCAG 2.2 AA automated and manual audit findings triaged.
- [ ] Camera QR and manual fallback tested on physical devices.

## 5. Business and legal

- [ ] Restaurant opening hours, overnight schedules, turnover and no-show grace rules approved.
- [ ] Cancellation, deposit, refund, commission and support SLAs approved.
- [ ] Privacy notice, terms, consent and messaging practices reviewed by qualified counsel.
- [ ] At least one restaurant pilot agreement and named operational owner.
- [ ] Pilot entry criteria and rollback plan approved.

## 6. Pilot and launch decision

- [ ] Supervised pilot scenarios completed.
- [ ] Payments/refunds reconciled end-to-end.
- [ ] No unresolved critical/high defects.
- [ ] Partner feedback and measured pilot report reviewed.
- [ ] Investor materials use only evidenced claims.
- [ ] Business, engineering and operations owners sign off.

## Required approvals

Record approver, role, date/time UTC, commit SHA, environment, evidence links and accepted residual risks. Any critical financial-integrity, authorization or personal-data issue is a no-go. Do not merge, deploy or enable live payments solely because CI is green.


## CI evidence update — 2026-12-21

- [x] Four required GitHub Actions workflows passed on application-code commit `2d2c1a76fc29a6d49244bfbd50d4af4ce427d138`; documentation-only commits followed, so rerun CI on the final branch head before merge.
- [x] Database integration checks — run `50814973625`.
- [x] Production configuration validation — run `50814973531`.
- [x] Restaurant Platform Validation — run `50814973535`.
- [x] Playwright E2E, including the configured mobile Chromium project — run `50814973859`.

This closes the source/CI execution gate for the current head only. PR review, branch synchronization assessment, staging verification, provider sandbox execution, off-host recovery, manual accessibility, legal review and pilot acceptance remain open. PR #13 remains Draft and unmerged.


## Current branch checkpoint — 2026-12-22

Reviewed PR #13 head: `67ab5dda3daa97d872b7f775fb78c0b63227f86f`.

- [x] Restaurant Platform Validation — run 50994929240.
- [x] Database integration checks — run 50994929372.
- [x] Production configuration validation — run 50994929449.
- [x] Playwright E2E — run 50994929318.
- [x] QR local rendering/scanning implementation and manual fallback covered by CI; physical device validation remains open.
- [x] Responsive and keyboard smoke coverage at 320/375/430px; this is not a WCAG 2.2 AA certification.
- [x] CI backup encryption/decryption round-trip and Redis AOF recovery checks are included in production configuration validation.
- [ ] Real off-host backup restore on a separate disposable database; record RPO/RTO.
- [ ] Staging host, DNS/TLS, private network, migration and role-based smoke journeys.
- [ ] Stripe/Epoint sandbox payment, webhook and refund execution; Twilio OTP/SMS delivery.
- [ ] Approve and reconcile commission rate and refund commission accounting.
- [ ] Physical iOS/Android, Safari/Firefox, screen-reader and full WCAG 2.2 AA review.
- [ ] Legal/business policy approval and supervised restaurant pilot.

**Decision:** keep PR #13 Draft and unmerged. All four CI workflows pass on the reviewed head, but external operational and approval gates remain. Do not describe the platform as production-ready.


## Backup verification and latest CI status — 2026-12-22

- [x] CI runs encrypted PostgreSQL backup archive creation, checksum verification, decryption, restore into a separate disposable database, and critical row/migration-count comparison.
- [ ] Configure protected off-host backup storage and restore a real off-host archive on a separate host.
- [ ] Record measured RPO/RTO and application-level post-restore smoke results.
- [ ] Latest documentation-head CI rerun: Database integration checks (50998986206), Restaurant Platform Validation (50998986183), Production configuration validation (50998986319), Playwright E2E (50998986094). These runs were still in progress when recorded; refresh their results before considering the branch verified.
- [ ] Staging, live Stripe/Epoint/Twilio sandbox execution, approved commission/refund policy, physical-device/screen-reader QA, legal approval and supervised pilot remain release gates.

**Decision remains NO-GO for production.** PR #13 stays Draft and unmerged; passing CI does not substitute for external operational evidence or business approvals.
