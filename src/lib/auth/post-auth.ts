import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PostAuthDestination = "/teacher" | "/school" | "/student" | "/onboarding";

type AuthClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/**
 * Resolves the only safe post-authentication landing page.
 * Role comes from the database profile, never from OAuth metadata or the client.
 *
 * The callback can pass the client/user it already exchanged so this helper does
 * not repeat client creation and auth.getUser() in the same request.
 */
export async function resolvePostAuthDestination(context?: {
  supabase: AuthClient;
  user: { id: string };
}): Promise<PostAuthDestination> {
  const supabase = context?.supabase ?? await createSupabaseServerClient();
  if (!supabase) return "/onboarding";

  const user = context?.user ?? (await supabase.auth.getUser()).data.user;
  if (!user) return "/onboarding";

  const [
    { data: profile },
    { data: membership },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, onboarding_completed")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("classroom_memberships")
      .select("classroom_id")
      .eq("student_id", user.id)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!profile) return "/onboarding";
  // A school manager account only ever uses the school portal; a teacher only the teacher workspace.
  if (profile.role === "school") return "/school";
  if (profile.role === "teacher") return "/teacher";
  return profile.onboarding_completed && membership ? "/student" : "/onboarding";
}

