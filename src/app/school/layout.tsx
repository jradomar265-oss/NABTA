import type { ReactNode } from "react";

import { SchoolShell } from "@/features/schools/school-shell";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * The school portal: a workspace of its own for the school as an institution.
 * Owners and admins manage teachers, classes and the subscription here; a teacher
 * who is a school member sees the read-only pages. Every page still re-checks the
 * school role on the server, and the database re-checks it again through RLS.
 */
export default async function SchoolLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("school");
  const supabase = await createSupabaseServerClient();
  const context = supabase ? await resolveSchoolContext(supabase, profile.id) : null;

  return (
    <SchoolShell displayName={profile.display_name} memberships={context?.memberships ?? []}>
      {children}
    </SchoolShell>
  );
}
