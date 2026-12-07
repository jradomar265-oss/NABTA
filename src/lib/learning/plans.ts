import type { SupabaseClient } from "@supabase/supabase-js";

/** Practice banks and student plans (individual plans, phase B). Reads go through RLS. */

export type BankStatus = "draft" | "approved";
export type StepStatus = "active" | "queued" | "mastered" | "needs_teacher";

/** Teacher-facing step labels per interface language ("en" | "ar", same values as Locale in src/i18n/config.ts). */
export const STEP_LABELS: Record<"en" | "ar", Record<StepStatus, string>> = {
  en: {
    active: "Working on it", // i18n-ignore (English half of a bilingual table)
    queued: "Next",
    mastered: "Mastered",
    needs_teacher: "Needs your help", // i18n-ignore (English half of a bilingual table)
  },
  ar: {
    active: "يعمل عليه",
    queued: "التالي",
    mastered: "أتقنه",
    needs_teacher: "يحتاج مساعدتك",
  },
};

/** English labels, kept for existing callers; prefer STEP_LABELS[locale]. */
export const STEP_LABEL: Record<StepStatus, string> = STEP_LABELS.en;

export type BankQuestionRow = {
  id: string;
  position: number;
  purpose: "practice" | "check";
  difficulty: "easy" | "medium" | "hard";
  kind: "multiple_choice" | "true_false";
  prompt: string;
  options: string[];
  correct_index: number;
  explanation: string;
  hint: string;
  option_misconceptions: string[] | null;
};

export type BankRow = {
  id: string;
  objective_id: string;
  lesson_id: string;
  teacher_id: string;
  status: BankStatus;
  explanation: string;
  worked_example: { problem: string; steps: string[]; answer: string };
  remedies: { misconception: string; hint: string }[];
  teacher_note: string | null;
  teacher_link: string | null;
  approved_at: string | null;
  updated_at: string;
};

export async function loadBank(supabase: SupabaseClient, objectiveId: string): Promise<{ bank: BankRow | null; questions: BankQuestionRow[] }> {
  const { data: bank } = await supabase
    .from("objective_banks")
    .select("id, objective_id, lesson_id, teacher_id, status, explanation, worked_example, remedies, teacher_note, teacher_link, approved_at, updated_at")
    .eq("objective_id", objectiveId)
    .maybeSingle();
  if (!bank) return { bank: null, questions: [] };
  const { data: questions } = await supabase
    .from("bank_questions")
    .select("id, position, purpose, difficulty, kind, prompt, options, correct_index, explanation, hint, option_misconceptions")
    .eq("bank_id", bank.id)
    .order("position");
  return { bank: bank as BankRow, questions: (questions ?? []) as BankQuestionRow[] };
}

/** Status of each objective's bank, for the mastery map. */
export async function loadBankStatuses(supabase: SupabaseClient, objectiveIds: string[]): Promise<Map<string, BankStatus>> {
  if (objectiveIds.length === 0) return new Map();
  const { data } = await supabase.from("objective_banks").select("objective_id, status").in("objective_id", objectiveIds);
  return new Map(((data ?? []) as { objective_id: string; status: BankStatus }[]).map((row) => [row.objective_id, row.status]));
}

export type PlanStep = {
  id: string;
  planId: string;
  objectiveId: string;
  objectiveStatement: string;
  lessonTitle: string;
  position: number;
  status: StepStatus;
  startStatus: "gap" | "developing";
  startAccuracy: number;
  misconception: string | null;
  hint: string | null;
  checkRounds: number;
  /** When it began waiting for the teacher. */
  flaggedAt: string | null;
  /** Set when the teacher marked it mastered after going through it. */
  resolvedAt: string | null;
  practiceAnswers: number;
  practiceRight: number;
};

export type StudentPlan = { id: string; studentId: string; updatedAt: string; steps: PlanStep[] };

export async function loadClassPlans(supabase: SupabaseClient, classroomId: string): Promise<{ ok: true; plans: StudentPlan[] } | { ok: false }> {
  const { data, error } = await supabase
    .from("student_plans")
    .select("id, student_id, updated_at, student_plan_steps(id, objective_id, position, status, start_status, start_accuracy, misconception, hint, check_rounds, flagged_at, resolved_at, plan_attempts(round, is_correct), lesson_objectives(statement, lessons(title)))")
    .eq("classroom_id", classroomId)
    .eq("status", "active");
  if (error) return { ok: false };
  type Raw = {
    id: string; student_id: string; updated_at: string;
    student_plan_steps: {
      id: string; objective_id: string; position: number; status: StepStatus; start_status: "gap" | "developing"; start_accuracy: number;
      misconception: string | null; hint: string | null; check_rounds: number; flagged_at: string | null; resolved_at: string | null;
      plan_attempts: { round: number; is_correct: boolean }[] | null;
      lesson_objectives: { statement: string; lessons: { title: string } | { title: string }[] | null } | null;
    }[];
  };
  const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;
  return {
    ok: true,
    plans: ((data ?? []) as unknown as Raw[]).map((plan) => ({
      id: plan.id,
      studentId: plan.student_id,
      updatedAt: plan.updated_at,
      steps: plan.student_plan_steps
        .map((step) => ({
          id: step.id,
          planId: plan.id,
          objectiveId: step.objective_id,
          objectiveStatement: step.lesson_objectives?.statement ?? "Objective",
          lessonTitle: one(step.lesson_objectives?.lessons)?.title ?? "",
          position: step.position,
          status: step.status,
          startStatus: step.start_status,
          startAccuracy: step.start_accuracy,
          misconception: step.misconception,
          hint: step.hint,
          checkRounds: step.check_rounds,
          flaggedAt: step.flagged_at,
          resolvedAt: step.resolved_at,
          practiceAnswers: (step.plan_attempts ?? []).filter((a) => a.round === 0).length,
          practiceRight: (step.plan_attempts ?? []).filter((a) => a.round === 0 && a.is_correct).length,
        }))
        .sort((a, b) => a.position - b.position),
    })),
  };
}


export type TeacherFlag = {
  stepId: string;
  classroomId: string;
  classroomName: string;
  studentId: string;
  objectiveStatement: string;
  lessonTitle: string;
  flaggedAt: string | null;
  practiceAnswers: number;
  practiceRight: number;
};

/**
 * Every objective waiting for this teacher, oldest first, across the classes they teach.
 * RLS keeps it to their classes; plans in other classes are not readable at all.
 */
export async function loadTeacherFlags(supabase: SupabaseClient): Promise<{ ok: true; flags: TeacherFlag[] } | { ok: false }> {
  const { data, error } = await supabase
    .from("student_plan_steps")
    .select("id, flagged_at, plan_attempts(round, is_correct), student_plans!inner(student_id, classroom_id, status, classrooms(name)), lesson_objectives(statement, lessons(title))")
    .eq("status", "needs_teacher")
    .eq("student_plans.status", "active")
    .order("flagged_at", { ascending: true, nullsFirst: true })
    .limit(50);
  if (error) return { ok: false };
  type Raw = {
    id: string; flagged_at: string | null;
    plan_attempts: { round: number; is_correct: boolean }[] | null;
    student_plans: Rel<{ student_id: string; classroom_id: string; classrooms: Rel<{ name: string }> }>;
    lesson_objectives: Rel<{ statement: string; lessons: Rel<{ title: string }> }>;
  };
  return {
    ok: true,
    flags: ((data ?? []) as unknown as Raw[]).flatMap((row) => {
      const plan = first(row.student_plans);
      if (!plan) return [];
      const objective = first(row.lesson_objectives);
      const practice = (row.plan_attempts ?? []).filter((a) => a.round === 0);
      return [{
        stepId: row.id,
        classroomId: plan.classroom_id,
        classroomName: first(plan.classrooms)?.name ?? "Class",
        studentId: plan.student_id,
        objectiveStatement: objective?.statement ?? "Objective",
        lessonTitle: first(objective?.lessons)?.title ?? "",
        flaggedAt: row.flagged_at,
        practiceAnswers: practice.length,
        practiceRight: practice.filter((a) => a.is_correct).length,
      }];
    }),
  };
}

type Rel<T> = T | T[] | null;
const first = <T,>(value: Rel<T> | undefined): T | null => (Array.isArray(value) ? value[0] : value) ?? null;

/** Plan counts for one class, with no student names: what Axis may read. */
export type PlanSummary = {
  studentsWithPlans: number;
  objectivesWorking: number;
  objectivesMastered: number;
  /** Mastered by the student in a check, without the teacher stepping in. */
  masteredInCheck: number;
  studentsNeedingHelp: number;
  objectivesNeedingHelp: number;
};

export function summarisePlans(plans: StudentPlan[]): PlanSummary {
  const steps = plans.flatMap((plan) => plan.steps);
  return {
    studentsWithPlans: plans.filter((plan) => plan.steps.length > 0).length,
    objectivesWorking: steps.filter((step) => step.status === "active").length,
    objectivesMastered: steps.filter((step) => step.status === "mastered").length,
    masteredInCheck: steps.filter((step) => step.status === "mastered" && !step.resolvedAt).length,
    studentsNeedingHelp: plans.filter((plan) => plan.steps.some((step) => step.status === "needs_teacher")).length,
    objectivesNeedingHelp: steps.filter((step) => step.status === "needs_teacher").length,
  };
}