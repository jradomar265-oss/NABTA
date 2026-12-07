import { directDifficulty, type DifficultyDirection, type DifficultyMix } from "@/lib/learning/difficulty-director";
import type { requireActionRole } from "@/lib/auth/action-role";
import { pickLanguage, type Locale } from "@/lib/ai/language";

if (typeof window !== "undefined") throw new Error("Difficulty evidence loading is server-only.");

type SupabaseActionClient = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

/** Teacher-facing refusals, in the interface language of the teacher who asked. */
const TEXT = {
  en: {
    classroomUnverified: "The classroom could not be verified.", // i18n-ignore
    classroomNotOwned: "That classroom does not belong to this teacher.", // i18n-ignore
    assignmentUnverified: "The classroom assignment could not be verified.", // i18n-ignore
    notAssigned: "That lesson is not assigned to the selected classroom.", // i18n-ignore
    analysisUnverified: "The class analysis could not be verified.", // i18n-ignore
    noAnalysis: "Run the class learning analysis before adapting difficulty.", // i18n-ignore
    noRecommendation: "The latest analysis has no usable difficulty recommendation.", // i18n-ignore
    noReason: "The latest analysis recommendation has no reason.", // i18n-ignore
    badSnapshot: "The analysis evidence snapshot is unavailable or invalid.", // i18n-ignore
    badStudentCount: "The analysis evidence snapshot has an invalid student count.", // i18n-ignore
  },
  ar: {
    classroomUnverified: "تعذّر التحقق من الفصل.",
    classroomNotOwned: "هذا الفصل لا يتبع هذا المعلم.",
    assignmentUnverified: "تعذّر التحقق من إسناد الدرس إلى الفصل.",
    notAssigned: "هذا الدرس غير مُسنَد إلى الفصل المختار.",
    analysisUnverified: "تعذّر التحقق من تحليل الفصل.",
    noAnalysis: "شغّل تحليل تعلّم الفصل قبل تكييف مستوى الصعوبة.",
    noRecommendation: "لا يتضمّن أحدث تحليل توصية صعوبة قابلة للاستخدام.",
    noReason: "توصية أحدث تحليل لا تذكر سببًا.",
    badSnapshot: "لقطة أدلة التحليل غير متاحة أو غير صالحة.",
    badStudentCount: "عدد الطلاب في لقطة أدلة التحليل غير صالح.",
  },
};

export type TrustedDifficultyMix =
  | {
      ok: true;
      analysisId: string;
      direction: DifficultyDirection;
      reason: string;
      mix: DifficultyMix;
      evidence: { studentsWithAnswers: number; objectives: { objectiveId: string; attempts: number; studentsAttempted: number }[] };
      limitations: string[];
    }
  | { ok: false; message: string };

/**
 * Loads the latest class-level analysis for an owned, assigned classroom and
 * rebuilds the Difficulty Director input from trusted aggregate evidence only.
 * The client supplies no evidence, mix or recommendation; only the classroom id
 * and an explicit confirmation are accepted by the caller.
 */
export async function loadTrustedDifficultyMix(args: {
  supabase: SupabaseActionClient;
  userId: string;
  classroomId: string;
  lessonId: string;
  questionCount: number;
  /** Interface language of the teacher; refusals follow it. Defaults to English. */
  locale?: Locale;
}): Promise<TrustedDifficultyMix> {
  const { supabase, userId, classroomId, lessonId, questionCount } = args;
  const t = pickLanguage(TEXT, args.locale);

  const { data: classroom, error: classroomError } = await supabase
    .from("classrooms")
    .select("id")
    .eq("id", classroomId)
    .eq("teacher_id", userId)
    .maybeSingle();
  if (classroomError) return { ok: false, message: t.classroomUnverified };
  if (!classroom) return { ok: false, message: t.classroomNotOwned };

  const { data: assignment, error: assignmentError } = await supabase
    .from("lesson_assignments")
    .select("lesson_id")
    .eq("classroom_id", classroomId)
    .eq("lesson_id", lessonId)
    .maybeSingle();
  if (assignmentError) return { ok: false, message: t.assignmentUnverified };
  if (!assignment) return { ok: false, message: t.notAssigned };

  const { data: analysis, error: analysisError } = await supabase
    .from("learning_analyses")
    .select("id, observations, evidence_snapshot")
    .eq("teacher_id", userId)
    .eq("classroom_id", classroomId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (analysisError) return { ok: false, message: t.analysisUnverified };
  if (!analysis) return { ok: false, message: t.noAnalysis };

  const observations = analysis.observations as
    | { difficultyRecommendation?: { direction?: unknown; reason?: unknown } | null }
    | null;
  const recommendation = observations?.difficultyRecommendation;
  const direction = recommendation?.direction;
  const reason = recommendation?.reason;
  if (direction !== "easier" && direction !== "harder" && direction !== "keep") {
    return { ok: false, message: t.noRecommendation };
  }
  if (typeof reason !== "string" || reason.trim().length === 0) {
    return { ok: false, message: t.noReason };
  }

  const snapshot = analysis.evidence_snapshot as
    | {
        totals?: { studentsWithAnswers?: unknown };
        objectives?: { objectiveId?: unknown; attempts?: unknown; studentsAttempted?: unknown }[];
      }
    | null;
  if (!snapshot || typeof snapshot !== "object" || !snapshot.totals || !Array.isArray(snapshot.objectives)) {
    return { ok: false, message: t.badSnapshot };
  }

  const studentsWithAnswers = snapshot.totals.studentsWithAnswers;
  if (typeof studentsWithAnswers !== "number" || !Number.isInteger(studentsWithAnswers) || studentsWithAnswers < 0) {
    return { ok: false, message: t.badStudentCount };
  }

  const objectives = snapshot.objectives
    .filter((objective) => typeof objective.attempts === "number" && objective.attempts > 0)
    .map((objective) => ({
      objectiveId: typeof objective.objectiveId === "string" ? objective.objectiveId : "",
      attempts: objective.attempts as number,
      studentsAttempted: typeof objective.studentsAttempted === "number" ? objective.studentsAttempted : 0,
    }))
    .filter((objective) => objective.objectiveId.length > 0);

  const director = directDifficulty({
    direction,
    reason,
    questionCount,
    evidence: { studentsWithAnswers, objectives },
  });
  if (!director.ok) return { ok: false, message: director.reason };

  return {
    ok: true,
    analysisId: (analysis as { id: string }).id,
    direction: director.direction,
    reason: director.reason,
    mix: director.mix,
    evidence: director.evidence,
    limitations: director.limitations,
  };
}
