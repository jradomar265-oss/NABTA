import type { SupabaseClient } from "@supabase/supabase-js";

export type ClassFeature = "advanced_ai" | "interventions";

/**
 * Shown when a class's school plan does not include a feature. Kept here (not in a catalogue)
 * because AI code under src/lib imports this file and the scripts/ai check build cannot reach
 * src/i18n (rootDir is src/lib). Same text as `schoolActions.planRules.notInPlan`.
 */
const NOT_IN_PLAN_TEXT = {
  en: "Your school's plan does not include this. It is part of Growth and Scale.", // i18n-ignore
  ar: "باقة مدرستك لا تتضمن هذه الميزة، وهي متاحة في باقتي Growth وScale.",
} as const;

/** Shown when a class's school plan does not include a feature. `locale` is "en" | "ar" as in `@/i18n/config`. */
export const notInPlanMessage = (locale: "en" | "ar") => NOT_IN_PLAN_TEXT[locale] ?? NOT_IN_PLAN_TEXT.en;
/** The English sentence, kept for existing callers. */
export const NOT_IN_PLAN = NOT_IN_PLAN_TEXT.en;

/**
 * Whether the class's school plan includes a feature. Classes outside a school have every
 * feature, and so does every class before migration 054. The database enforces the same
 * rule on insert; this check runs first so no AI request is made for nothing.
 */
export async function classHasFeature(supabase: Pick<SupabaseClient, "rpc">, classroomId: string, feature: ClassFeature) {
  const { data, error } = await supabase.rpc("classroom_has_feature", { p_classroom_id: classroomId, p_feature: feature });
  // Before migration 054 the function does not exist (PGRST202): every feature. Any other
  // failure is not a yes, so no paid request is made that the database would then refuse.
  if (error) return error.code === "PGRST202";
  return data !== false;
}
