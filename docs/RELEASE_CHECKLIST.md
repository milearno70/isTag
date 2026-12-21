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

- [x] Four required GitHub Actions workflows passed on application-code commit `2d2c1a76fc29a6d49244bfbd50d4af4ce427d138`; three documentation-only commits followed, so rerun CI on current branch head `51ab6afe431e617d70cc9def22c4464bd2d04078` before merge.
- [x] Database integration checks — run `50814973625`.
- [x] Production configuration validation — run `50814973531`.
- [x] Restaurant Platform Validation — run `50814973535`.
- [x] Playwright E2E, including the configured mobile Chromium project — run `50814973859`.

This closes the source/CI execution gate for the current head only. PR review, branch synchronization assessment, staging verification, provider sandbox execution, off-host recovery, manual accessibility, legal review and pilot acceptance remain open. PR #13 remains Draft and unmerged.
