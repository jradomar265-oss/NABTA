import type { SupabaseClient } from "@supabase/supabase-js";

/** One row from `school_overview`. Only an Owner or Admin can read it. */
export type SchoolOverview = {
  students: number;
  teachers: number;
  classes: number;
  active_students: number;
  assigned_lessons: number;
  study_rate: number | null;
  average_score: number | null;
  pending_invitations: number;
  classes_without_teacher: string[];
  plan: string | null;
  billing_period: "monthly" | "annual" | null;
  valid_until: string | null;
  plan_active: boolean;
  max_teachers: number | null;
  max_classes: number | null;
  max_students_per_class: number | null;
  max_teachers_per_class: number | null;
  features: string[];
};

export async function loadSchoolOverview(supabase: SupabaseClient, schoolId: string) {
  const { data } = await supabase.rpc("school_overview", { p_school_id: schoolId });
  return ((data ?? []) as SchoolOverview[])[0] ?? null;
}

export const percent = (value: number | null) => (value === null ? "–" : `${value}%`);

export const day = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
