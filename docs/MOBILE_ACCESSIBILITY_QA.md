# IS-TAG mobile and accessibility QA

## Scope

Test customer, partner and admin experiences at narrow mobile widths and desktop widths. Automated CI is necessary but does not replace real-device, keyboard, screen-reader or camera testing.

## Responsive viewport matrix

| Profile | Viewport | Required checks |
|---|---:|---|
| Small phone | 320 × 640 | No horizontal page overflow; controls remain reachable |
| Common phone | 375 × 812 | Booking and checkout flow usable without zoom |
| Large phone | 430 × 932 | Layout does not stretch or obscure primary actions |
| Tablet portrait | 768 × 1024 | Navigation and forms remain usable |
| Desktop | 1440 × 900 | No regressions to desktop information hierarchy |

Test these routes and states:
- `/`, `/venues`, `/restaurants`, `/compare`
- `/venues/{venueId}`, `/venues/{venueId}/table-booking`, `/table-reservations`
- `/reservations`, `/reservations/{reservationId}`, `/waitlist`, `/payment/{reservationId}`
- `/profile`, `/partner`, `/partner/table-reservations`, `/partner/analytics`, `/admin`

Use seeded synthetic data and authenticated role-specific accounts for protected routes.

## WCAG 2.2 AA checklist

- [ ] All functionality is keyboard operable; focus order follows the visual and task order.
- [ ] Visible focus indicator is present and not obscured by sticky headers/dialogs.
- [ ] Skip-to-content link works; one meaningful main landmark and correctly nested headings exist.
- [ ] Inputs have persistent programmatic labels; required fields and errors are announced.
- [ ] Validation errors identify the field and explain how to correct it.
- [ ] Dialogs trap focus while open, close predictably and return focus to the trigger.
- [ ] Text contrast meets 4.5:1 for normal text and 3:1 for large text; non-text controls have sufficient contrast.
- [ ] Status is not communicated by color alone.
- [ ] Touch targets meet WCAG 2.2 target-size requirements or the applicable spacing exception.
- [ ] Text resizes to 200% and reflows at 320 CSS pixels without loss of functionality.
- [ ] Reduced-motion preference is respected.
- [ ] Images have appropriate alternative text; decorative images are ignored by assistive technology.
- [ ] Tables and complex availability grids expose meaningful headers/labels.
- [ ] QR scanning has a keyboard/manual fallback and clear camera-permission failure state.

## Manual assistive-technology matrix

At minimum, test keyboard-only in Chromium, NVDA + Firefox/Chrome on Windows, VoiceOver + Safari on iOS, and TalkBack + Chrome on Android. Confirm reservation date/time, price/deposit, cancellation policy, waitlist status, payment result and QR check-in status are announced accurately.

## Defect severity

- **Blocker:** cannot complete reservation/payment/cancellation using keyboard or screen reader; data loss; focus trapped irrecoverably.
- **High:** inaccessible primary action, unlabeled form field, severe mobile overflow, unreadable contrast in core flow.
- **Medium:** non-critical navigation or secondary content accessibility defect.
- **Low:** cosmetic alignment or minor announcement inconsistency.

## Evidence template

For each issue record route, role, viewport/device, browser/AT, exact steps, expected/actual behavior, severity, screenshot/video with personal data removed, and linked issue/commit.

## Current status

The root layout includes a skip-to-content link and main landmark. No complete WCAG conformance claim or physical-device audit is made. This matrix must be executed and defects fixed before public launch.
