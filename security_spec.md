# CareerPath AI Security Specification

## 1. Data Invariants
1. Every user profile (`/users/{userId}`) belongs strictly to `userId == request.auth.uid`, requires verified email (`request.auth.token.email_verified == true`), and preserves immutable `uid`, `createdAt`, and `role` (self-escalation to `coordinator` is blocked unless the caller is already a verified admin).
2. Every career roadmap (`/roadmaps/{roadmapId}`) belongs strictly to `userId == request.auth.uid`; progress updates (`completedTaskIds`, `progressPercent`, `updatedAt`) are isolated to an explicit action branch and validate array sizes and numeric ranges (`0..100`).
3. Every skill assessment (`/skillAssessments/{assessmentId}`) belongs strictly to `userId == request.auth.uid`.
4. Readiness summaries (`/readinessSummaries/{userId}`) can only be written by the owner `userId`, and can only be read by the owner or an authorized Placement Coordinator (`isCoordinator()`).
5. Coordinator grants (`/coordinators/{coordinatorUid}`) and admin grants (`/admins/{adminUid}`) can only be created, listed, or deleted by `isAdmin()`.
6. All timestamps (`createdAt`, `updatedAt`) are strictly validated against `request.time`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1`
2. Unverified email write on `/users/u1` (`email_verified: false`)
3. Self-assigned coordinator escalation on `/users/u2` (`role: 'coordinator'` by non-admin)
4. Shadow field injection on `/users/u1` (`isAdmin: true` extra key)
5. Cross-user PII read (`u2` attempting `get` on `/users/u1`)
6. Blanket list scraping (`u2` attempting `list` on `/users` without coordinator role)
7. Cross-user roadmap creation (`u2` creating `/roadmaps/r1` with `userId: 'u1'`)
8. Immutable field tampering (`u1` updating `createdAt` or `userId` on `/roadmaps/r1`)
9. Value poisoning on roadmap progress (`progressPercent: 500` or string `"done"`)
10. Oversized ID poisoning (`/roadmaps/<1500_char_id>`)
11. Unapproved user writing to `/coordinators/u2`
12. Spoofed timestamp (`createdAt` set to past client timestamp instead of `request.time`)
