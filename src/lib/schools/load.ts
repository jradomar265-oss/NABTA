import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Teacher gate, client and selected school for a school page. */
export async function loadSchool(requestedSchoolId?: string) {
  const profile = await requireRole("teacher");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const context = await resolveSchoolContext(supabase, profile.id, requestedSchoolId);
  return { supabase, userId: profile.id, context };
}
