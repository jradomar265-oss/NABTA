import { addSchoolTeacher, changeSchoolTeacher } from "@/app/actions/school-operations";
import { SchoolNav } from "@/features/schools/school-nav";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type TeacherRow = { membership_id: string; user_id: string; display_name: string; school_role: string; status: string; classroom_count: number };

export default async function SchoolTeachersPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-600">No active school membership.</main>;

  let teachers: TeacherRow[] = [];
  if (context.canManage) {
    const { data } = await supabase!.rpc("list_school_teachers", { p_school_id: context.school.id });
    teachers = (data ?? []) as TeacherRow[];
  } else {
    const { data } = await supabase!
      .from("school_memberships")
      .select("id, user_id, school_role, status")
      .eq("school_id", context.school.id)
      .eq("user_id", user!.id);
    teachers = (data ?? []).map((membership) => ({
      membership_id: membership.id as string,
      user_id: membership.user_id as string,
      display_name: "You",
      school_role: membership.school_role as string,
      status: membership.status as string,
      classroom_count: 0,
    }));
  }

  const { data: events } = context.canManage
    ? await supabase!
      .from("school_membership_events")
      .select("id, subject_user_id, event_type, previous_role, new_role, previous_status, new_status, created_at")
      .eq("school_id", context.school.id)
      .order("created_at", { ascending: false })
      .limit(20)
    : { data: [] };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400">NABTA Axis</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">{context.school.name}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">Teacher management · {context.membership.school_role}</p>
      </header>
      <SchoolNav schoolId={context.school.id} />
      {params.error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{params.error}</p> : null}
      {params.notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{params.notice}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">School teachers</h2>
        {teachers.length ? (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {teachers.map((teacher) => (
              <li key={teacher.user_id} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{teacher.display_name || "Unnamed account"}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{teacher.school_role} · {teacher.status} · {teacher.classroom_count} assigned class{teacher.classroom_count === 1 ? "" : "es"}</p>
                </div>
                {context.canManage ? (
                  <form action={changeSchoolTeacher} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="membershipId" value={teacher.membership_id} />
                    <input type="hidden" name="userId" value={teacher.user_id} />
                    <select name="status" defaultValue={teacher.status} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950" aria-label="Membership status">
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                      <option value="ended">Ended</option>
                    </select>
                    <select name="role" defaultValue={teacher.school_role} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950" aria-label="School role">
                      <option value="teacher">Teacher</option>
                      <option value="admin">Admin</option>
                      <option value="owner">Owner</option>
                    </select>
                    <select name="reason" defaultValue="removed" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950" aria-label="End reason">
                      <option value="removed">Removed</option>
                      <option value="left">Left</option>
                      <option value="transferred">Transferred</option>
                      <option value="account_closed">Account closed</option>
                    </select>
                    <button className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200" type="submit">Update</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No teacher memberships yet.</p>}
      </section>

      {context.canManage ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Add an existing teacher</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">The account must already have a global teacher profile. No email is sent.</p>
          <form action={addSchoolTeacher} className="mt-4 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Teacher user ID
              <input name="userId" required placeholder="Existing teacher UUID" className="h-11 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">School role
              <select name="schoolRole" defaultValue="teacher" className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950">
                <option value="teacher">Teacher</option>
                <option value="admin">Admin</option>
                <option value="owner">Owner</option>
              </select>
            </label>
            <button type="submit" className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800">Add teacher</button>
          </form>
        </section>
      ) : null}

      {context.canManage && events?.length ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Membership history</h2>
          <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            {events.map((event) => <li key={event.id as string}>{event.event_type} · {event.previous_role ?? "—"} → {event.new_role ?? "—"} · {event.new_status ?? ""}</li>)}
          </ul>
        </section>
      ) : null}
    </main>
  );
}


