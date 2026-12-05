import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Filter for `.or()` on classrooms: the classes a teacher leads, plus school classes they
 * share. Before migration 054 the shared table does not exist and only led classes match.
 */
export async function taughtClasses(supabase: Pick<SupabaseClient, "from">, userId: string) {
  const { data } = await supabase.from("school_class_teachers").select("classroom_id").eq("user_id", userId);
  const shared = (data ?? []).map((row) => row.classroom_id as string);
  return shared.length > 0 ? `teacher_id.eq.${userId},id.in.(${shared.join(",")})` : `teacher_id.eq.${userId}`;
}
