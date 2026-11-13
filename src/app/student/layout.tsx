import type { ReactNode } from "react";

import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StudentShell } from "@/components/shells/student-shell";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("student");
  // Read-only: the shell needs the XP/level that the page already displays.
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const { data } = user && supabase
    ? await supabase.from("profiles").select("display_name, xp, level").eq("id", user.id).maybeSingle()
    : { data: null };

  // Deep link for the "Ask" destination: the student's current assignment.
  const { data: assignmentRows } = user && supabase
    ? await supabase.from("lesson_assignments").select("id").order("assigned_at", { ascending: true })
    : { data: null };
  const { data: studyRows } = user && supabase
    ? await supabase.from("lesson_study_progress").select("assignment_id").eq("student_id", user.id)
    : { data: null };
  const studied = new Set(((studyRows ?? []) as { assignment_id: string }[]).map((row) => row.assignment_id));
  const assignments = (assignmentRows ?? []) as { id: string }[];
  const current = assignments.find((row) => !studied.has(row.id)) ?? assignments[0];
  const askHref = current ? `/student/quest/${current.id}#ask` : undefined;

  return (
    <StudentShell askHref={askHref} displayName={data?.display_name ?? profile.display_name} level={data?.level ?? 1} xp={data?.xp ?? 0}>
      {children}
    </StudentShell>
  );
}
