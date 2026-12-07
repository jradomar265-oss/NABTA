import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Per-student mastery of each objective, as computed by public.classroom_mastery().
 * The status policy lives in that SQL function (owner decision, 2026-12-05):
 * fewer than 3 answers = insufficient, 80%+ = mastered, 60-79% = developing, below 60% = gap.
 */
export type MasteryStatus = "mastered" | "developing" | "gap" | "insufficient";

export type MasteryCell = {
  studentId: string;
  studentName: string;
  lessonId: string;
  lessonTitle: string;
  objectiveId: string;
  objectiveStatement: string;
  objectivePosition: number;
  answers: number;
  correct: number;
  accuracy: number;
  status: MasteryStatus;
  /** Named only when the student chose answers revealing it at least twice. */
  topMisconception: string | null;
  misconceptionCount: number;
  lastAnsweredAt: string;
};

/** Teacher-facing mastery labels per interface language ("en" | "ar", same values as Locale in src/i18n/config.ts). */
export const MASTERY_LABELS: Record<"en" | "ar", Record<MasteryStatus, string>> = {
  en: {
    mastered: "Mastered",
    developing: "Developing",
    gap: "Gap",
    insufficient: "Not enough answers", // i18n-ignore (English half of a bilingual table)
  },
  ar: {
    mastered: "متقَن",
    developing: "قيد النمو",
    gap: "فجوة",
    insufficient: "إجابات غير كافية",
  },
};

/** English labels, kept for existing callers; prefer MASTERY_LABELS[locale]. */
export const MASTERY_LABEL: Record<MasteryStatus, string> = MASTERY_LABELS.en;

export const MASTERY_POLICY = { minAnswers: 3, mastered: 80, developing: 60 } as const;

type Row = {
  student_id: string; student_name: string; lesson_id: string; lesson_title: string;
  objective_id: string; objective_statement: string; objective_position: number;
  answers: number; correct: number; accuracy: number; status: MasteryStatus;
  top_misconception: string | null; misconception_count: number; last_answered_at: string;
};

export async function loadClassroomMastery(supabase: SupabaseClient, classroomId: string): Promise<{ ok: true; cells: MasteryCell[] } | { ok: false }> {
  const { data, error } = await supabase.rpc("classroom_mastery", { p_classroom_id: classroomId });
  if (error) return { ok: false };
  return {
    ok: true,
    cells: ((data ?? []) as Row[]).map((row) => ({
      studentId: row.student_id,
      studentName: row.student_name,
      lessonId: row.lesson_id,
      lessonTitle: row.lesson_title,
      objectiveId: row.objective_id,
      objectiveStatement: row.objective_statement,
      objectivePosition: row.objective_position,
      answers: row.answers,
      correct: row.correct,
      accuracy: row.accuracy,
      status: row.status,
      topMisconception: row.top_misconception,
      misconceptionCount: row.misconception_count,
      lastAnsweredAt: row.last_answered_at,
    })),
  };
}

export type MasteryLesson = { id: string; title: string; lastAnsweredAt: string; objectives: { id: string; statement: string; position: number }[] };

/** Lessons with at least one answer, most recently answered first, objectives in lesson order. */
export function masteryLessons(cells: MasteryCell[]): MasteryLesson[] {
  const lessons = new Map<string, MasteryLesson>();
  for (const cell of cells) {
    const lesson = lessons.get(cell.lessonId) ?? { id: cell.lessonId, title: cell.lessonTitle, lastAnsweredAt: cell.lastAnsweredAt, objectives: [] };
    if (cell.lastAnsweredAt > lesson.lastAnsweredAt) lesson.lastAnsweredAt = cell.lastAnsweredAt;
    if (!lesson.objectives.some((objective) => objective.id === cell.objectiveId)) {
      lesson.objectives.push({ id: cell.objectiveId, statement: cell.objectiveStatement, position: cell.objectivePosition });
    }
    lessons.set(cell.lessonId, lesson);
  }
  return [...lessons.values()]
    .sort((a, b) => b.lastAnsweredAt.localeCompare(a.lastAnsweredAt))
    .map((lesson) => ({ ...lesson, objectives: lesson.objectives.sort((a, b) => a.position - b.position) }));
}

/** For one objective: how many students are in each status, and the most common misconception. */
export function objectiveSummary(cells: MasteryCell[], objectiveId: string) {
  const own = cells.filter((cell) => cell.objectiveId === objectiveId);
  const count = (status: MasteryStatus) => own.filter((cell) => cell.status === status).length;
  const misconceptions = new Map<string, number>();
  for (const cell of own) if (cell.topMisconception) misconceptions.set(cell.topMisconception, (misconceptions.get(cell.topMisconception) ?? 0) + 1);
  const [common] = [...misconceptions.entries()].sort((a, b) => b[1] - a[1]);
  return {
    mastered: count("mastered"),
    developing: count("developing"),
    gap: count("gap"),
    insufficient: count("insufficient"),
    commonMisconception: common ? { text: common[0], students: common[1] } : null,
  };
}
