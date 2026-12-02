import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StudentNav } from "@/components/student-nav";
import { StudentSidebar } from "@/components/student-sidebar";
import { SessionPrefetch } from "@/components/session-prefetch";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("student");
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?setup=required");

  const { data: membership } = await supabase
    .from("classroom_memberships")
    .select("classroom_id")
    .eq("student_id", profile.id)
    .limit(1)
    .maybeSingle();

  if (!profile.onboarding_completed || !membership) redirect("/onboarding");

  return (
    <div className="s-shell" data-surface="student">
      <SessionPrefetch role="student" scope={profile.id} />
      <StudentSidebar />
      <div className="lg:ps-64">
        <main className="s-wrap lg:max-w-[72rem] lg:px-8 lg:pt-8">{children}</main>
      </div>
      <StudentNav />
    </div>
  );
}
