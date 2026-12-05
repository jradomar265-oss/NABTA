import Link from "next/link";

import { createSchoolTeacherAccount } from "@/app/actions/school-accounts";
import { addSchoolTeacher, changeSchoolTeacher } from "@/app/actions/school-operations";
import { buttonClasses } from "@/components/ui";
import { ListSearch, matches, paginate, Pager } from "@/features/schools/list-tools";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string; q?: string; page?: string }>;
type TeacherRow = { membership_id: string; user_id: string; display_name: string; school_role: string; status: string; classroom_count: number };

export default async function SchoolTeachersPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("school");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <NoSchool />;

  let teachers: TeacherRow[] = [];
  if (context.canManage) {
    const { data } = await supabase!.rpc("list_school_teachers", { p_school_id: context.school.id });
    teachers = (data ?? []) as TeacherRow[];
  } else {
    const [{ data }, { count }] = await Promise.all([
      supabase!
        .from("school_memberships")
        .select("id, user_id, school_role, status")
        .eq("school_id", context.school.id)
        .eq("user_id", user!.id),
      supabase!
        .from("classrooms")
        .select("id", { count: "exact", head: true })
        .eq("school_id", context.school.id)
        .eq("teacher_id", user!.id)
        .is("archived_at", null),
    ]);
    teachers = (data ?? []).map((membership) => ({
      membership_id: membership.id as string,
      user_id: membership.user_id as string,
      display_name: "You",
      school_role: membership.school_role as string,
      status: membership.status as string,
      classroom_count: count ?? 0,
    }));
  }

  const classes = context.canManage
    ? ((await supabase!
        .from("classrooms")
        .select("id, name")
        .eq("school_id", context.school.id)
        .is("archived_at", null)
        .order("name")).data ?? []) as { id: string; name: string }[]
    : [];
  const isOwner = context.membership.school_role === "owner";

  const list = paginate(teachers.filter((teacher) => matches(params.q, teacher.display_name)), params.page);

  return (
    <SchoolFrame
      action={context.canManage ? <Link className={buttonClasses("secondary")} href={`/school/invitations?school=${context.school.id}`}>Invite existing accounts</Link> : null}
      context={context}
      error={params.error}
      notice={params.notice}
      title="Teachers"
    >
      {context.canManage ? <CreateTeacher classes={classes} isOwner={isOwner} schoolId={context.school.id} /> : null}

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        {context.canManage ? <ListSearch label="Search by name" query={params.q ?? ""} schoolId={context.school.id} /> : null}
        {list.rows.length ? (
          <ul className="mt-4 divide-y divide-line">
            {list.rows.map((teacher) => (
              <li key={teacher.user_id} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-lg font-medium text-ink">{teacher.display_name || "Unnamed account"}</p>
                    <p className="text-sm text-ink-muted">{teacher.classroom_count} assigned class{teacher.classroom_count === 1 ? "" : "es"}{teacher.status === "active" ? "" : `, ${teacher.status}`}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${teacher.school_role === "teacher" ? "bg-mint-100 text-ink" : "bg-forest-700 text-white"}`}>{teacher.school_role}</span>
                </div>
                {context.canManage ? (
                  <details>
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-plant-700 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">Change role or status</summary>
                    <form action={changeSchoolTeacher} className="mt-2 grid gap-4 rounded-lg bg-canvas p-4 sm:grid-cols-3 sm:p-5">
                      <input type="hidden" name="schoolId" value={context.school.id} />
                      <input type="hidden" name="membershipId" value={teacher.membership_id} />
                      <input type="hidden" name="userId" value={teacher.user_id} />
                      {/* A teacher account stays a teacher; a school manager account moves only between Admin and Owner. */}
                      <label className="text-sm text-ink-soft">Role
                        <select name="role" defaultValue={teacher.school_role} className="nb-input mt-1 font-normal">
                          {teacher.school_role === "teacher" ? (
                            <option value="teacher">Teacher</option>
                          ) : (
                            <>
                              <option value="admin">Admin</option>
                              <option value="owner">Owner</option>
                            </>
                          )}
                        </select>
                      </label>
                      <label className="text-sm text-ink-soft">Status
                        <select name="status" defaultValue={teacher.status} className="nb-input mt-1 font-normal">
                          <option value="active">Active</option>
                          <option value="suspended">Suspended</option>
                          <option value="ended">Ended</option>
                        </select>
                      </label>
                      <label className="text-sm text-ink-soft">Reason, if ended
                        <select name="reason" defaultValue="removed" className="nb-input mt-1 font-normal">
                          <option value="removed">Removed</option>
                          <option value="left">Left</option>
                          <option value="transferred">Transferred</option>
                          <option value="account_closed">Account closed</option>
                        </select>
                      </label>
                      <button className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 sm:justify-self-start" type="submit">Update</button>
                    </form>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-sm text-ink-soft">{params.q ? "No teacher matches that search." : "No teachers yet."}</p>}
        <Pager page={list.page} pages={list.pages} params={{ school: context.school.id, q: params.q }} />
      </section>

      {context.canManage ? (
        <details className="rounded-xl border border-line bg-surface px-5 sm:px-6">
          <summary className="flex min-h-14 cursor-pointer items-center text-sm font-medium text-ink">Add an existing account by its ID</summary>
          <p className="text-sm text-ink-muted">A Teacher must be a teacher account. An Admin or Owner must be a school manager account.</p>
          <form action={addSchoolTeacher} className="flex flex-wrap items-end gap-3 pb-5">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="min-w-0 flex-1 basis-64 text-sm text-ink-soft">Teacher account ID<input className="nb-input mt-1 font-normal" name="userId" required /></label>
            <label className="text-sm text-ink-soft">Role
              <select className="nb-input mt-1 font-normal" defaultValue="teacher" name="schoolRole">
                <option value="teacher">Teacher</option>
                <option value="admin">Admin</option>
                <option value="owner">Owner</option>
              </select>
            </label>
            <button className={buttonClasses("secondary")} type="submit">Add account</button>
          </form>
        </details>
      ) : null}
    </SchoolFrame>
  );
}


function CreateTeacher({ schoolId, classes, isOwner }: { schoolId: string; classes: { id: string; name: string }[]; isOwner: boolean }) {
  return (
    <section aria-labelledby="create-teacher" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-xl font-medium text-ink" id="create-teacher">Create a teacher account</h2>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        NABTA emails the teacher a link to choose their own password. You never see it. The teacher can open their classes as soon as the password is set.
      </p>
      <form action={createSchoolTeacherAccount} className="mt-4 grid gap-4 sm:grid-cols-2">
        <input name="schoolId" type="hidden" value={schoolId} />
        <label className="text-sm text-ink-soft">Full name
          <input autoComplete="off" className="nb-input mt-1 font-normal" maxLength={80} name="displayName" required />
        </label>
        <label className="text-sm text-ink-soft">Work email
          <input autoComplete="off" className="nb-input mt-1 font-normal" maxLength={254} name="email" required type="email" />
        </label>
        <label className="text-sm text-ink-soft">Role in the school
          <select className="nb-input mt-1 font-normal" defaultValue="teacher" name="schoolRole">
            <option value="teacher">Teacher</option>
            {isOwner ? <option value="admin">Admin (can manage the school)</option> : null}
          </select>
        </label>
        <fieldset className="text-sm text-ink-soft sm:col-span-2">
          <legend>Classes to teach (optional, teachers only)</legend>
          {classes.length ? (
            <div className="mt-1 flex flex-wrap gap-2">
              {classes.map((classroom) => (
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 has-checked:border-plant-600 has-checked:bg-plant-50" key={classroom.id}>
                  <input className="size-4 accent-plant-600" name="classroomIds" type="checkbox" value={classroom.id} />
                  {classroom.name}
                </label>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-ink-muted">No classes yet. You can assign classes later on the Classes page.</p>
          )}
        </fieldset>
        <div className="sm:col-span-2">
          <button className={buttonClasses("primary")} type="submit">Create account and send email</button>
        </div>
      </form>
    </section>
  );
}