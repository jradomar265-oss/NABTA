/**
 * Quest progression — pure decision logic.
 *
 * No React, no Supabase, no Next.js: this module is imported by the loader, by the
 * quest route guard, and by the dependency-free check script, so the rules can be
 * exercised without a database or a server.
 *
 * Rules (global, across every classroom):
 *   completed → every lesson before the current one
 *   current   → the first lesson with no graded submission — exactly one, everywhere
 *   waiting   → the current lesson has no published assessment yet
 *   locked    → every lesson after the current one
 */

export type ProgressionStatus = "completed" | "available" | "studied" | "waiting" | "locked";

export type ProgressionRow = {
  id: string;
  completed: boolean;
  studied: boolean;
  hasPublishedAssessment: boolean;
};

export type ProgressionResult = {
  statuses: Map<string, ProgressionStatus>;
  /** The single actionable lesson, or null when every lesson is complete. */
  currentId: string | null;
};

export function resolveProgression(rows: ProgressionRow[]): ProgressionResult {
  const currentIndex = rows.findIndex((row) => !row.completed);
  const currentId = currentIndex === -1 ? null : rows[currentIndex].id;
  const statuses = new Map<string, ProgressionStatus>();

  rows.forEach((row, index) => {
    if (row.completed) {
      statuses.set(row.id, "completed");
      return;
    }
    if (index !== currentIndex) {
      statuses.set(row.id, "locked");
      return;
    }
    if (!row.hasPublishedAssessment) {
      statuses.set(row.id, "waiting");
      return;
    }
    statuses.set(row.id, row.studied ? "studied" : "available");
  });

  return { statuses, currentId };
}

export type GuardDecision = { allowed: true } | { allowed: false; redirectTo: string };

/** May the student open `requestedId` directly, and where should they go if not? */
export function decideLessonAccess(rows: ProgressionRow[], requestedId: string): GuardDecision {
  const { statuses, currentId } = resolveProgression(rows);
  const status = statuses.get(requestedId);

  // Everything the student may open: completed (review), the current lesson in any
  // of its three shapes (available / studied / waiting).
  if (status === "completed" || status === "available" || status === "studied" || status === "waiting") {
    return { allowed: true };
  }

  if (currentId && currentId !== requestedId) return { allowed: false, redirectTo: currentId };
  return { allowed: true };
}
