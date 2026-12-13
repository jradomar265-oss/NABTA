import type { requireActionRole } from "@/lib/auth/action-role";
import { isMissingPlan, parseInterventionPlan, rebuildInterventionPlan, type InterventionPlanV1 } from "@/lib/learning/intervention-plan";

type Supabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

/** The columns of an intervention that its plan can be read or rebuilt from. */
export type PlanSource = {
  id: string;
  classroom_id: string;
  lesson_id: string;
  objective_id: string | null;
  title: string;
  rationale: string | null;
  scope: string | null;
  student_id: string | null;
  plan: unknown;
  practice_assessment_id: string | null;
  follow_up_assessment_id: string | null;
};

type QuestionRow = { assessment_id: string; objective_id: string | null; difficulty: string | null };

const NONE = { plan: null, rebuilt: false } as const;

/**
 * The plan of an intervention: the stored one, or, for a row saved without a plan, one rebuilt
 * from its own target and saved questions (evidence marked insufficient, nothing invented).
 * Reads only. A rebuilt plan is stored by the caller when the teacher reviews the practice.
 * A plan that is stored but does not parse is not replaced: it returns null.
 */
export async function readInterventionPlan(
  supabase: Supabase,
  row: PlanSource,
): Promise<{ plan: InterventionPlanV1 | null; rebuilt: boolean }> {
  const stored = parseInterventionPlan(row.plan);
  if (stored) return { plan: stored, rebuilt: false };
  if (!isMissingPlan(row.plan)) return NONE;
  if (!row.practice_assessment_id || !row.follow_up_assessment_id) return NONE;

  const { data: questions } = await supabase
    .from("questions")
    .select("assessment_id, objective_id, difficulty")
    .in("assessment_id", [row.practice_assessment_id, row.follow_up_assessment_id]);
  const rows = (questions ?? []) as QuestionRow[];
  const practice = rows.filter((question) => question.assessment_id === row.practice_assessment_id);
  const followUp = rows.filter((question) => question.assessment_id === row.follow_up_assessment_id);
  if (practice.length === 0 || followUp.length === 0) return NONE;

  // Some rows name the objective only on their questions.
  const named = [...new Set(rows.map((question) => question.objective_id).filter((id): id is string => Boolean(id)))];
  const objectiveId = row.objective_id ?? (named.length === 1 ? named[0] : null);
  if (!objectiveId) return NONE;
  const { data: objective } = await supabase
    .from("lesson_objectives")
    .select("statement")
    .eq("id", objectiveId)
    .eq("lesson_id", row.lesson_id)
    .maybeSingle();
  const statement = (objective?.statement as string | undefined)?.trim();
  if (!statement) return NONE;

  try {
    const plan = rebuildInterventionPlan({
      classroomId: row.classroom_id,
      lessonId: row.lesson_id,
      objectiveId,
      objectiveStatement: statement,
      scope: row.scope === "student" ? "student" : "class",
      studentId: row.student_id,
      rationale: row.rationale?.trim() || row.title,
      practiceDifficulties: practice.map((question) => question.difficulty),
      followUpDifficulties: followUp.map((question) => question.difficulty),
    });
    return { plan, rebuilt: true };
  } catch {
    return NONE;
  }
}
