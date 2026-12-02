import type { SupabaseClient } from "@supabase/supabase-js";

export type SchoolContext = {
  school: { id: string; name: string; status: string };
  membership: { id: string; school_role: string; status: string };
  memberships: Array<{ id: string; school_id: string; school_role: string; status: string }>;
  canManage: boolean;
};

export async function resolveSchoolContext(
  supabase: SupabaseClient,
  userId: string,
  requestedSchoolId?: string,
): Promise<SchoolContext | null> {
  const { data: memberships } = await supabase
    .from("school_memberships")
    .select("id, school_id, school_role, status")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("started_at", { ascending: true });
  if (!memberships?.length) return null;

  const selected = memberships.find((membership) => membership.school_id === requestedSchoolId) ?? memberships[0];
  const { data: school } = await supabase
    .from("schools")
    .select("id, name, status")
    .eq("id", selected.school_id)
    .maybeSingle();
  if (!school) return null;

  return {
    school: { id: school.id as string, name: school.name as string, status: school.status as string },
    membership: { id: selected.id as string, school_role: selected.school_role as string, status: selected.status as string },
    memberships: memberships.map((membership) => ({
      id: membership.id as string,
      school_id: membership.school_id as string,
      school_role: membership.school_role as string,
      status: membership.status as string,
    })),
    canManage: selected.school_role === "owner" || selected.school_role === "admin",
  };
}
