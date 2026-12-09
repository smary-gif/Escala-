# Security Specification — ClickCannabis Escala

## 1. Data Invariants
1. Every `/schedules/{scheduleId}` document MUST have `ownerId == request.auth.uid`, verified email (`request.auth.token.email_verified == true`), and server timestamps `createdAt == request.time`, `updatedAt == request.time`.
2. Every subcollection document (`days`, `subsectors`, `people`, `shifts`) under `/schedules/{scheduleId}` derives read/write authorization strictly from the parent schedule's `ownerId == request.auth.uid` via the Master Gate `isScheduleOwner(scheduleId)`.
3. Every `Shift` document MUST reference an existing `dayId`, `subsectorId`, and `personId` within the same `/schedules/{scheduleId}` workspace (verified via `existsAfter`).
4. All document IDs (`scheduleId`, `dayId`, `subsectorId`, `personId`, `shiftId`) MUST match `^[a-zA-Z0-9_\-]+$` and be at most 128 chars.
5. No shadow/ghost fields are permitted on create (`keys().hasAll(...) && keys().hasOnly(...)`) or update (`affectedKeys().hasOnly(...)`).
6. `ownerId` and `createdAt` on `/schedules/{scheduleId}` are immutable after creation.

## 2. The "Dirty Dozen" Payloads
1. Unauthenticated read/list on `/schedules` -> PERMISSION_DENIED.
2. Unverified email (`email_verified: false`) creating a schedule -> PERMISSION_DENIED.
3. Spoofed `ownerId` (setting `ownerId` to another user's UID on create) -> PERMISSION_DENIED.
4. Client-forged `createdAt` or `updatedAt` timestamp != `request.time` -> PERMISSION_DENIED.
5. Ghost field injection (`isAdmin: true` or `extraField: 123`) on schedule create -> PERMISSION_DENIED.
6. Updating immutable `ownerId` or `createdAt` on `/schedules/{scheduleId}` -> PERMISSION_DENIED.
7. Non-owner attempting `get`, `list`, `create`, `update`, or `delete` on another user's `/schedules/{scheduleId}/shifts` -> PERMISSION_DENIED.
8. Oversized string (>100 chars) in `Person.fullName` or (>128 chars) document ID poisoning -> PERMISSION_DENIED.
9. Invalid hex color (non-`#RRGGBB`) in `Subsector.color` or `Person.avatarColor` -> PERMISSION_DENIED.
10. Invalid `Shift.shiftValue` (negative number or string type poisoning) -> PERMISSION_DENIED.
11. Orphaned `Shift` referencing a non-existent `dayId`, `subsectorId`, or `personId` -> PERMISSION_DENIED.
12. Invalid `ScheduleDay.dateIso` format (not `YYYY-MM-DD`) or `openTime` format (not `HH:MM`) -> PERMISSION_DENIED.
