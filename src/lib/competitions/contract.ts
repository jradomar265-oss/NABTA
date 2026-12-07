/**
 * Narrow typed contracts for the Competitions / Leaderboard database surface.
 *
 * Source of truth: `supabase/migrations/202611010016_competitions_leaderboard.sql`
 * and `supabase/migrations/202611010017_class_students.sql`.
 * Only fields that those migrations actually expose are declared here.
 */

import type { Locale } from "@/i18n/config";
import { pick } from "@/i18n/define";
import { teacherCompetitions } from "@/i18n/messages/teacher-competitions";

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

export type CompetitionErrorKey = keyof (typeof teacherCompetitions)["en"]["errors"];

/**
 * PostgreSQL raises plain-text exceptions from these functions. Translate the
 * known ones into teacher/student-facing sentences; never surface raw SQL.
 * The patterns match the database's English text; the sentences live in the
 * teacher-competitions catalogue.
 */
const ERROR_MAP: Array<[RegExp, CompetitionErrorKey]> = [
  [/not authenticated/i, "sessionExpired"],
  [/not authorized for this classroom/i, "noAccess"],
  [/dates required/i, "datesRequired"],
  [/assessment must be a challenge/i, "challengeOnly"],
  [/closure fields must be empty before publication/i, "closeData"],
  [/active_revision must be 0 in a draft/i, "cannotPublish"],
  [/only a closed competition can be rebuilt/i, "rebuildClosedOnly"],
  [/an audit reason of at least 5 characters is required/i, "reasonFive"],
  [/competition must be closed with a completed revision/i, "closeFirst"],
  [/no XP reward configured/i, "noXpReward"],
  [/already voided/i, "alreadyVoided"],
  [/voiding requires a meaningful reason|a reason is required to void an award/i, "reasonFive"],
  [/competition not found/i, "competitionNotFound"],
  [/award not found/i, "awardNotFound"],
  [/assessment must be published/i, "assessmentPublished"],
  [/only a challenge can host a competition/i, "challengeOnly"],
  [/assessment belongs to a different teacher/i, "otherTeacher"],
  [/assessment lesson is not assigned to this classroom/i, "assignLesson"],
  [/assessment not found/i, "assessmentNotFound"],
  [/classroom not found/i, "classNotFound"],
  [/only a draft can be published/i, "draftPublishOnly"],
  [/only a draft can be edited/i, "draftEditOnly"],
  [/only a published competition can be closed/i, "publishedCloseOnly"],
  [/competition already closed/i, "alreadyClosed"],
  [/invalid transition/i, "badTransition"],
  [/published configuration is immutable/i, "immutable"],
  [/early closure requires an audit reason/i, "earlyReason"],
  [/closes_at must be in the future/i, "closesFuture"],
  [/closes_at must follow opens_at|opens_at must precede closes_at/i, "closesAfterOpens"],
  [/xp_reward out of range|participation_xp out of range|marks_reward out of range|winner_count out of range/i, "rewardRange"],
  [/title too short|title must be/i, "titleShort"],
  [/rewards unlock at the scheduled closing time/i, "rewardsUnlock"],
  [/marks unlock at the scheduled closing time/i, "marksUnlock"],
  [/void all active awards before rebuilding results/i, "voidBeforeRebuild"],
  [/the active revision is not complete|no completed revision exists/i, "resultsNotReady"],
  [/revision is not complete|revision does not exist/i, "resultsIncomplete"],
  [/student is not in the active result snapshot/i, "notInResults"],
  [/marks already approved/i, "marksApproved"],
  [/marks exceed the configured maximum/i, "marksOverMax"],
  [/marks must be greater than zero/i, "marksPositive"],
  [/a reason is required to void an award/i, "reasonFive"],
  [/award is already voided/i, "alreadyVoided"],
  [/awards must target the active revision/i, "resultsChanged"],
  [/is_winner must match the snapshot/i, "awardMismatch"],
  [/duplicate key value/i, "duplicate"],
  [/permission denied/i, "permission"],
];

/** The catalogue key for a raw database error. */
export function competitionErrorKey(raw: string | null | undefined): CompetitionErrorKey {
  const message = (raw ?? "").trim();
  if (!message) return "empty";
  for (const [pattern, key] of ERROR_MAP) {
    if (pattern.test(message)) return key;
  }
  // Unknown database text: never echo it verbatim.
  return "unknown";
}

export function competitionErrorMessage(raw: string | null | undefined, locale: Locale = "en"): string {
  return pick(teacherCompetitions, locale).errors[competitionErrorKey(raw)];
}

/** Leaderboard visibility is decided by the database; this is the user-facing note. */
export const leaderboardEmptyMessage = (locale: Locale = "en") => pick(teacherCompetitions, locale).leaderboardEmpty;
export const LEADERBOARD_EMPTY_MESSAGE = leaderboardEmptyMessage("en");
