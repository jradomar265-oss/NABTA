/**
 * Safety rules for replacing an existing AI-generated challenge assessment.
 *
 * Regeneration currently replaces questions/answer keys wholesale. This module is
 * deliberately pure and dependency-free so the decision can be unit-tested and so
 * the server action cannot accidentally mutate protected data before asking.
 *
 * Protected data = an assessment that is approved/published, or that already has
 * student submissions (graded attempts and XP-backed evidence).
 */

export type AssessmentRegenerationState = {
  /** Existing challenge assessment id, or null when none exists yet. */
  assessmentId: string | null;
  /** Existing assessment status (draft/approved/published) or null when none exists. */
  status: string | null;
  /** Number of student submissions, or null when it could not be verified. */
  submissionCount: number | null;
  /** False when the safety lookup itself failed; fail closed in that case. */
  verified: boolean;
};

/**
 * Returns a teacher-readable reason when regeneration must be blocked, or null
 * when it is safe (no assessment yet, or an unattempted draft).
 */
export function regenerationBlockReason(state: AssessmentRegenerationState): string | null {
  if (!state.verified) {
    return "NABTA could not verify whether this challenge already has student work, so nothing was changed. Try again.";
  }
  if (state.assessmentId === null && state.status === null) return null;

  if (state.status !== "draft") {
    const label =
      state.status === "approved"
        ? "approved"
        : state.status === "published"
          ? "published"
          : "no longer a draft";
    return `This challenge is already ${label}. Regenerating would overwrite a live assessment; nothing was changed. Keep this challenge and create a new lesson for a fresh assessment.`; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  if (state.submissionCount === null) {
    return "NABTA could not verify student attempts for this challenge, so nothing was changed. Try again.";
  }

  if (state.submissionCount > 0) {
    return `This challenge already has ${state.submissionCount} student attempt${state.submissionCount === 1 ? "" : "s"}. Regenerating would destroy graded student work and XP-linked evidence, so nothing was changed. Keep this challenge and create a new lesson for a fresh assessment.`;
  }

  return null;
}
