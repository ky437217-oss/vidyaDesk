# VidyaDesk Security Specification (Phase 0 TDD)

## 1. Data Invariants
- Every record lives under `/users/{userId}/...` and belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
- PII (`email`) lives strictly inside `/users/{userId}/private/profile` with owner-only `get`, `create`, and `update` (no `list`, no cross-user reads).
- Document IDs must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
- `createdAt` must equal `request.time` on `create` and is immutable on `update`. `updatedAt` must equal `request.time` on `create` and `update`.
- `QuizResult`, `StudySession`, and `ChatMessage` are append-only/deletable records (`allow update: if false;`).
- Every string has explicit `.size()` bounds; every array has explicit `.size()` bounds and first-element type validation.
- No shadow/unknown fields allowed (`hasAll` + `hasOnly` on `create`, `affectedKeys().hasOnly(...)` on `update`).

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-user profile read**: User B runs `get('/users/userA/private/profile')`.
2. **Unverified email write**: User A with `email_verified: false` attempts to create a `SmartNote`.
3. **Owner spoofing**: User A creates `/users/userA/notes/n1` with `ownerId: "userB"`.
4. **Shadow field injection on create**: User A creates a `SmartNote` containing extra key `isAdmin: true`.
5. **Shadow field injection on update**: User A updates a `StudyTask` with extra key `bonusScore: 999`.
6. **ID poisoning**: User A creates `/users/userA/tasks/<150-char-invalid-id!@#>`.
7. **Timestamp forgery**: User A creates a `QuizResult` with client timestamp instead of `request.time`.
8. **Score inflation / out-of-range**: User A creates a `QuizResult` with `score: 150` or `correctCount > totalQuestions`.
9. **Immutable log tampering**: User A attempts `update` on `/users/userA/quizResults/q1`.
10. **Unbounded array abuse**: User A creates a `SmartNote` with 25 `tags` or 30 `flashcards`.
11. **Value poisoning on update**: User A updates `StudyTask.durationMinutes` to `"lots"` (wrong type) or `9999`.
12. **Blanket list scraping**: User B attempts `list('/users/userA/notes')` or `list('/users/userA/private')`.
