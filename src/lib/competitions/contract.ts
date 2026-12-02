/**
 * Narrow typed contracts for the Competitions / Leaderboard database surface.
 *
 * Source of truth: `supabase/migrations/202611010016_competitions_leaderboard.sql`
 * and `supabase/migrations/202611010017_class_students.sql`.
 * Only fields that those migrations actually expose are declared here.
 */

export const COMPETITION_STATUSES = ["draft", "published", "closed"] as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];

export type CompetitionRow = {
  id: string;
  classroom_id: string;
  assessment_id: string;
  created_by: string;
  title: string;
  opens_at: string;
  closes_at: string;
  xp_reward: number;
  participation_xp: number;
  marks_reward: number;
  winner_count: number;
  status: CompetitionStatus;
  closed_at: string | null;
  early_closed_at: string | null;
  early_close_reason: string | null;
  active_revision: number;
  created_at: string;
};

/** Result rows of the active revision only (RLS: teacher = class, student = own row). */
export type CompetitionResultRow = {
  competition_id: string;
  revision: number;
  student_id: string;
  best_score: number;
  best_total: number;
  best_pct: number;
  best_at: string;
  ord: number;
  is_winner: boolean;
};

export type AwardKind = "xp_winner" | "xp_participation" | "marks";

export type CompetitionAwardRow = {
  id: string;
  competition_id: string;
  results_revision: number;
  student_id: string;
  kind: AwardKind;
  amount: number;
  is_winner: boolean;
  awarded_at: string;
  marks_approved_by: string | null;
  marks_approved_at: string | null;
  voided_at: string | null;
  settlement_eligible: boolean;
};

export type CompetitionAwardWithSettlement = CompetitionAwardRow & {
  settled: boolean;
  reversed: boolean;
};

/** `public.class_students(uuid)` — teacher-only identity for own classroom. */
export type ClassStudentRow = {
  student_id: string;
  display_name: string;
};

/** `public.class_top10(uuid)` — exactly these three fields, nothing else. */
export type ClassTop10Row = {
  rank: number;
  display_name: string;
  class_xp: number;
};

/** Assessment shape the create form may choose from (published challenges only). */
export type EligibleAssessment = {
  id: string;
  title: string;
  lesson_id: string;
  lesson_title: string;
};

/** A single class the signed-in student belongs to. */
export type StudentClassroom = {
  id: string;
  name: string;
};

/** RPC parameter names are transcribed from the verified function signatures. */
export const RPC = {
  createDraft: "create_competition_draft",
  updateDraft: "update_competition_draft",
  publish: "publish_competition",
  close: "close_competition",
  rebuild: "rebuild_competition_results",
  awardXp: "award_competition_xp",
  settleXp: "settle_competition_awards",
  settlementState: "competition_award_settlement_state",
  approveMarks: "approve_competition_marks",
  classTop10: "class_top10",
  classStudents: "class_students",
} as const;

/**
 * PostgreSQL raises plain-text exceptions from these functions. Translate the
 * known ones into teacher/student-facing sentences; never surface raw SQL.
 */
const ERROR_MAP: Array<[RegExp, string]> = [
  [/not authenticated/i, "Your session expired. Sign in again."],
  [/not authorized for this classroom/i, "You do not have access to this classroom."],
  [/dates required/i, "Set both the opening and closing time."],
  [/assessment must be a challenge/i, "Only a published challenge can host a competition."],
  [/closure fields must be empty before publication/i, "This competition already has close data."],
  [/active_revision must be 0 in a draft/i, "This competition cannot be published in its current state."],
  [/only a closed competition can be rebuilt/i, "Only a closed competition can be recalculated."],
  [/an audit reason of at least 5 characters is required/i, "Give a reason of at least 5 characters."],
  [/competition must be closed with a completed revision/i, "Close the competition before awarding rewards."],
  [/no XP reward configured/i, "No XP reward is configured for this competition."],
  [/already voided/i, "That award is already voided."],
  [/voiding requires a meaningful reason|a reason is required to void an award/i, "Give a reason of at least 5 characters."],
  [/competition not found/i, "That competition could not be found."],
  [/award not found/i, "That award could not be found."],
  [/assessment must be published/i, "Choose an assessment your teacher has published."],
  [/only a challenge can host a competition/i, "Only a published challenge can host a competition."],
  [/assessment belongs to a different teacher/i, "That assessment belongs to another teacher."],
  [/assessment lesson is not assigned to this classroom/i, "Assign the lesson to this class first."],
  [/assessment not found/i, "That assessment could not be found."],
  [/classroom not found/i, "That class could not be found."],
  [/only a draft can be published/i, "Only a draft can be published."],
  [/only a draft can be edited/i, "Only drafts can be edited."],
  [/only a published competition can be closed/i, "Only a published competition can be closed."],
  [/competition already closed/i, "This competition is already closed."],
  [/invalid transition/i, "That status change is not allowed."],
  [/published configuration is immutable/i, "Published competitions cannot be changed."],
  [/early closure requires an audit reason/i, "An early close needs a reason of at least 10 characters."],
  [/closes_at must be in the future/i, "The closing time must be in the future."],
  [/closes_at must follow opens_at|opens_at must precede closes_at/i, "The closing time must be after the opening time."],
  [/xp_reward out of range|participation_xp out of range|marks_reward out of range|winner_count out of range/i, "One of the reward values is out of range."],
  [/title too short|title must be/i, "Give the competition a title of at least 3 characters."],
  [/rewards unlock at the scheduled closing time/i, "Rewards unlock at the scheduled closing time, even if the competition closed early."],
  [/marks unlock at the scheduled closing time/i, "Marks unlock at the scheduled closing time."],
  [/void all active awards before rebuilding results/i, "Void the active awards before recalculating results."],
  [/the active revision is not complete|no completed revision exists/i, "Results are not ready yet."],
  [/revision is not complete|revision does not exist/i, "Results for this competition are not complete."],
  [/student is not in the active result snapshot/i, "That student is not part of this competition's results."],
  [/marks already approved/i, "These marks were already approved. Void the award first."],
  [/marks exceed the configured maximum/i, "That is more than the marks configured for this competition."],
  [/marks must be greater than zero/i, "Marks must be greater than zero."],
  [/a reason is required to void an award/i, "Give a reason of at least 5 characters."],
  [/award is already voided/i, "That award is already voided."],
  [/awards must target the active revision/i, "The competition results changed. Reload and try again."],
  [/is_winner must match the snapshot/i, "The award details no longer match the results."],
  [/duplicate key value/i, "This class already has a competition for that assessment."],
  [/permission denied/i, "You do not have permission to do that."],
];

export function competitionErrorMessage(raw: string | null | undefined): string {
  const message = (raw ?? "").trim();
  if (!message) return "Something went wrong. Please try again.";
  for (const [pattern, friendly] of ERROR_MAP) {
    if (pattern.test(message)) return friendly;
  }
  // Unknown database text: never echo it verbatim.
  return "That action could not be completed. Please check the details and try again.";
}

/** Leaderboard visibility is decided by the database; this is the user-facing note. */
export const LEADERBOARD_EMPTY_MESSAGE =
  "No class XP has been awarded yet. Rankings appear once work is graded.";
