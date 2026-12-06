/**
 * Firestore Security Rules Verification Suite (Phase 0 TDD Specification)
 * Validates the Dirty Dozen attack vectors against firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 'DD-01', name: 'Unauthenticated read on /users/{userId}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-02', name: 'Unverified email write on /users/{userId}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-03', name: 'Self-assigned coordinator escalation on create/update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-04', name: 'Shadow field injection (extra unknown key)', expected: 'PERMISSION_DENIED' },
  { id: 'DD-05', name: 'Cross-user PII read on /users/{otherUid}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-06', name: 'Student attempting blanket list on /readinessSummaries', expected: 'PERMISSION_DENIED' },
  { id: 'DD-07', name: 'Cross-user roadmap creation (userId != auth.uid)', expected: 'PERMISSION_DENIED' },
  { id: 'DD-08', name: 'Immutable createdAt tampering on update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-09', name: 'Out-of-bounds progressPercent (> 100) on roadmap update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-10', name: 'Oversized document ID (> 128 chars) poisoning', expected: 'PERMISSION_DENIED' },
  { id: 'DD-11', name: 'Non-admin attempting to grant /coordinators/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-12', name: 'Client-spoofed timestamp (updatedAt != request.time)', expected: 'PERMISSION_DENIED' },
] as const;
