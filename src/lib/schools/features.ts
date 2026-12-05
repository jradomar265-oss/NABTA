import type { SupabaseClient } from "@supabase/supabase-js";

export type ClassFeature = "advanced_ai" | "interventions";

export const NOT_IN_PLAN = "Your school's plan does not include this. It is part of Growth and Scale.";

/**
 * Whether the class's school plan includes a feature. Classes outside a school have every
 * feature, and so does every class before migration 054. The database enforces the same
 * rule on insert; this check runs first so no AI request is made for nothing.
 */
export async function classHasFeature(supabase: Pick<SupabaseClient, "rpc">, classroomId: string, feature: ClassFeature) {
  const { data } = await supabase.rpc("classroom_has_feature", { p_classroom_id: classroomId, p_feature: feature });
  return data !== false;
}
