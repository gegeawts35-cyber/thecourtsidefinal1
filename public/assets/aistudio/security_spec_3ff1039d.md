# JRCC Courtside — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Every unmatched path is denied read and write access.
2. **Public vs. Private Split (PII Isolation)**: `slotAvailability` holds zero PII (`date`, `courtId`, `courtName`, `hour`, `status`, `bookingId`, `userId`, `updatedAt`). Player names, phone numbers, emails, notes, and payment receipts live exclusively in `bookings`, which is strictly restricted to the owning `userId` or a verified Admin.
3. **Verified Admin RBAC**: Admin access requires `request.auth != null && request.auth.token.email_verified == true` AND either matching the bootstrapped owner email (`gegeawts35@gmail.com`) or existing in `/admins/$(request.auth.uid)`.
4. **No Self-Approval / No Walk-In Spoofing**: Customers may only create `bookings` where `status == 'Verifying'`, `isWalkIn == false`, `userId == request.auth.uid`, and `receiptData` is a non-empty `data:image/` URL bounded to `<= 220000` chars.
5. **Atomic Slot Locking**: Creating a customer booking requires `existsAfter` verification linking the booking document and its first `slotAvailability` lock document. Double-booking is blocked because `slotAvailability` create fails if `{date}_{courtId}_{hour}` already exists.
6. **Immutable Ownership & Timestamps**: `userId` and `createdAt` cannot change on update; `createdAt` and `updatedAt` must equal `request.time`.
7. **Terminal State Locking**: Once a booking reaches `Cancelled`, non-admin users cannot update it. Customers cannot update booking status at all.
8. **Strict Key & Size Enforcement**: Every create enforces `keys().hasAll(...)` and `keys().hasOnly(...)`; every update uses `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.

## 2. Dirty Dozen Attack Payloads (Must Return `PERMISSION_DENIED`)
1. **Identity Spoofing on Booking Create**: Customer creates booking with `userId: "victim-uid"` instead of `request.auth.uid`.
2. **Self-Approval Shortcut**: Customer creates booking with `status: "Confirmed"` or `isWalkIn: true`.
3. **Shadow Field Injection**: Customer creates booking including ghost field `approvedByAdmin: true`.
4. **Email Spoofing**: Caller presents `email: "gegeawts35@gmail.com"` with `email_verified: false`.
5. **PII Cross-Read**: Player B calls `get` or `list` on `/bookings` belonging to Player A.
6. **Client-Delegated List Scrape**: Unsigned or signed-in non-admin runs unbounded `list` on `/bookings` without `where('userId', '==', uid)`.
7. **Double-Booking Overwrite**: Player B tries to overwrite an existing `/slotAvailability/2026-12-20_c1_18` document.
8. **Oversized Receipt Poisoning**: Customer sends `receiptData` of length `> 220000` characters.
9. **ID Poisoning**: Attacker writes to `/courts/` with a 200-char ID or invalid characters (`../hack`).
10. **Client Timestamp Forgery**: Customer sets `createdAt` to a past/future client timestamp instead of `serverTimestamp()`.
11. **Non-Admin Rate Tampering**: Regular player tries to update `/courts/c1` rate to `0` or `/settings/general` GCash number.
12. **Role Escalation**: Regular player attempts to create `/admins/{ownUid}` to become admin.

## 3. Verification Matrix
All 12 attack vectors above are enforced directly inside `DRAFT_firestore.rules` / `firestore.rules` and verified via `@firebase/eslint-plugin-security-rules`.
