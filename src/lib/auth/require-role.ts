import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** student, teacher, or school: a school manager (Owner/Admin), who never teaches a class. */
export type AppRole = "student" | "teacher" | "school";

/** Each account type has one home, and never sees the others' workspaces. */
export function homeFor(role: string): "/student" | "/teacher" | "/school" {
  return role === "teacher" ? "/teacher" : role === "school" ? "/school" : "/student";
}

type Profile = {
  id: string;
  display_name: string;
  role: AppRole;
  xp: number;
  level: number;
  onboarding_completed: boolean;
};

export const requireRole = cache(async (role: AppRole): Promise<Profile> => {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    redirect("/login?setup=required");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, display_name, xp, level, onboarding_completed")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile) {
    redirect("/login?profile=missing");
  }

  if (profile.role !== role) {
    redirect(homeFor(profile.role));
  }

  return profile as Profile;
});