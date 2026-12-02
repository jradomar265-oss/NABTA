import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AppRole = "student" | "teacher";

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
    redirect(profile.role === "teacher" ? "/teacher" : "/student");
  }

  return profile as Profile;
});