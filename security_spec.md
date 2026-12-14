# İS-TAG Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be created with `uid == request.auth.uid` and `role == "CUSTOMER"`; users can never self-assign `"PARTNER"` or `"ADMIN"`.
2. PII (`email`, `phone`, `contactPhone`) is strictly isolated to the owning user (`request.auth.uid`) or verified admin (`isAdmin()`). No `list` query is allowed on `users` or `partnerApplications` for non-admins unless constrained by `resource.data.ownerId == request.auth.uid`.
3. A `Reservation` must have `ownerId == request.auth.uid`, valid `YYYY-MM-DD` date (`size() == 10`), `guests >= 1 && guests <= 2000`, `total >= 0`, `deposit >= 0`, `currency == "AZN"`, and start in `status == "HELD"`.
4. Terminal states (`CANCELLED`, `EXPIRED`, `COMPLETED`) on `Reservation` are locked against non-admin updates.
5. `createdAt` is immutable and must equal `request.time` on creation; `updatedAt` must equal `request.time` on creation and update.
6. Document IDs in path variables must satisfy `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `size() <= 128`).
7. `UserPreferences` arrays are bounded (`favoriteIds.size() <= 30`, `compareIds.size() <= 3`).
8. `VenueMenu` writes require `PARTNER` or `ADMIN` role (`packages.size() <= 30`, `extras.size() <= 100`). `PaymentRecord` and `RefundRecord` transitions are owner-isolated on create and admin-only on status updates/refund approval.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Escalation on Signup**: `create /users/{uid}` with `{ role: "ADMIN" }` -> `PERMISSION_DENIED`.
2. **Role Escalation on Update**: `update /users/{uid}` changing `role` to `"PARTNER"` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: `get /users/{otherUid}` as non-admin customer -> `PERMISSION_DENIED`.
4. **Cross-User Reservation Scrape**: `list /reservations` without `where("ownerId", "==", uid)` -> `PERMISSION_DENIED`.
5. **Reservation Owner Spoofing**: `create /reservations/{id}` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: `create /reservations/{id}` with extra field `isPaid: true` -> `PERMISSION_DENIED`.
7. **Status Shortcutting**: `create /reservations/{id}` directly with `status: "CONFIRMED"` -> `PERMISSION_DENIED`.
8. **Terminal State Tampering**: `update /reservations/{id}` when `existing().status == "CANCELLED"` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `create /reviews/{id}` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: `create /reviews/{1500_char_id}` -> `PERMISSION_DENIED`.
11. **Unverified Email Spoof**: Request where `request.auth.token.email == "amemmedli28@std.beu.edu.az"` but `email_verified == false` -> `PERMISSION_DENIED`.
12. **Unbounded Array / Type Poisoning**: `update /userPreferences/{uid}` with `compareIds: ["a","b","c","d"]` or `rating: "five"` on review -> `PERMISSION_DENIED`.
