import Link from "next/link";

import { createSchoolTeacherAccount, resendTeacherInvitation } from "@/app/actions/school-accounts";
import { addSchoolTeacher, changeSchoolTeacher } from "@/app/actions/school-operations";
import { buttonClasses } from "@/components/ui";
import { ListSearch, matches, paginate, Pager } from "@/features/schools/list-tools";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import type { Messages } from "@/i18n/define";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n } from "@/i18n/server";
import { activationState, type ActivationState } from "@/lib/auth/invite-state";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";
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
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.teachers;
  const label = (group: Record<string, string>, value: string) => group[value] ?? value;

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
      display_name: m.you,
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
  // Activation is read from Supabase Auth (service role, server only), for the rows on this page only.
  const activation = context.canManage ? await readActivation(list.rows.map((teacher) => teacher.user_id)) : new Map<string, Activation>();

  return (
    <SchoolFrame
      action={context.canManage ? <Link className={buttonClasses("secondary")} href={`/school/invitations?school=${context.school.id}`}>{t.inviteExisting}</Link> : null}
      context={context}
      error={params.error}
      notice={params.notice}
      title={t.title}
    >
      {context.canManage ? <CreateTeacher classes={classes} isOwner={isOwner} schoolId={context.school.id} t={t} /> : null}

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        {context.canManage ? <ListSearch label={t.searchByName} query={params.q ?? ""} schoolId={context.school.id} /> : null}
        {list.rows.length ? (
          <ul className="mt-4 divide-y divide-line">
            {list.rows.map((teacher) => (
              <li key={teacher.user_id} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-lg font-medium text-ink">{teacher.display_name || m.unnamedAccount}</p>
                    <p className="text-sm text-ink-muted">{fmt.plural(t.assignedClasses, teacher.classroom_count)}{teacher.status === "active" ? "" : fmt.fill(t.statusSuffix, { status: label(m.labels.status, teacher.status) })}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activation.has(teacher.user_id) ? <ActivationBadge state={activation.get(teacher.user_id)!.state} t={t} /> : null}
                    <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${teacher.school_role === "teacher" ? "bg-mint-100 text-ink" : "bg-forest-700 text-white"}`}>{label(m.labels.role, teacher.school_role)}</span>
                  </div>
                </div>
                {context.canManage && activation.get(teacher.user_id)?.state === "pending" && teacher.school_role !== "owner" && (teacher.school_role !== "admin" || isOwner) ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-canvas px-4 py-3" data-pending-teacher={teacher.user_id}>
                    <p className="text-sm text-ink-soft">
                      {activation.get(teacher.user_id)!.invitedAt
                        ? fmt.fill(t.pendingNote, { when: fmt.dateTime(activation.get(teacher.user_id)!.invitedAt!) })
                        : t.pendingNoteNoDate}
                    </p>
                    <form action={resendTeacherInvitation}>
                      <input name="schoolId" type="hidden" value={context.school.id} />
                      <input name="userId" type="hidden" value={teacher.user_id} />
                      <button className={buttonClasses("secondary")} type="submit">{t.resend}</button>
                    </form>
                  </div>
                ) : null}
                {context.canManage ? (
                  <details>
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-plant-700 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">{t.changeRoleStatus}</summary>
                    <form action={changeSchoolTeacher} className="mt-2 grid gap-4 rounded-lg bg-canvas p-4 sm:grid-cols-3 sm:p-5">
                      <input type="hidden" name="schoolId" value={context.school.id} />
                      <input type="hidden" name="membershipId" value={teacher.membership_id} />
                      <input type="hidden" name="userId" value={teacher.user_id} />
                      {/* A teacher account stays a teacher; a school manager account moves only between Admin and Owner. */}
                      <label className="text-sm text-ink-soft">{t.role}
                        <select name="role" defaultValue={teacher.school_role} className="nb-input mt-1 font-normal">
                          {teacher.school_role === "teacher" ? (
                            <option value="teacher">{t.roles.teacher}</option>
                          ) : (
                            <>
                              <option value="admin">{t.roles.admin}</option>
                              <option value="owner">{t.roles.owner}</option>
                            </>
                          )}
                        </select>
                      </label>
                      <label className="text-sm text-ink-soft">{t.status}
                        <select name="status" defaultValue={teacher.status} className="nb-input mt-1 font-normal">
                          <option value="active">{t.statuses.active}</option>
                          <option value="suspended">{t.statuses.suspended}</option>
                          <option value="ended">{t.statuses.ended}</option>
                        </select>
                      </label>
                      <label className="text-sm text-ink-soft">{t.reasonIfEnded}
                        <select name="reason" defaultValue="removed" className="nb-input mt-1 font-normal">
                          <option value="removed">{t.reasons.removed}</option>
                          <option value="left">{t.reasons.left}</option>
                          <option value="transferred">{t.reasons.transferred}</option>
                          <option value="account_closed">{t.reasons.account_closed}</option>
                        </select>
                      </label>
                      <button className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 sm:justify-self-start" type="submit">{t.update}</button>
                    </form>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-sm text-ink-soft">{params.q ? t.noMatch : t.none}</p>}
        <Pager page={list.page} pages={list.pages} params={{ school: context.school.id, q: params.q }} />
      </section>

      {context.canManage ? (
        <details className="rounded-xl border border-line bg-surface px-5 sm:px-6">
          <summary className="flex min-h-14 cursor-pointer items-center text-sm font-medium text-ink">{t.addById}</summary>
          <p className="text-sm text-ink-muted">{t.addByIdNote}</p>
          <form action={addSchoolTeacher} className="flex flex-wrap items-end gap-3 pb-5">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="min-w-0 flex-1 basis-64 text-sm text-ink-soft">{t.accountId}<input className="nb-input mt-1 font-normal" dir="ltr" name="userId" required /></label>
            <label className="text-sm text-ink-soft">{t.role}
              <select className="nb-input mt-1 font-normal" defaultValue="teacher" name="schoolRole">
                <option value="teacher">{t.roles.teacher}</option>
                <option value="admin">{t.roles.admin}</option>
                <option value="owner">{t.roles.owner}</option>
              </select>
            </label>
            <button className={buttonClasses("secondary")} type="submit">{t.addAccount}</button>
          </form>
        </details>
      ) : null}
    </SchoolFrame>
  );
}


type Activation = { state: ActivationState; invitedAt: string | null };

/** Activation state per user, from Supabase Auth. A failed read shows "unknown", never a guess. */
async function readActivation(userIds: string[]): Promise<Map<string, Activation>> {
  const out = new Map<string, Activation>();
  if (!userIds.length) return out;
  let admin;
  try {
    admin = createSchoolProvisioningClient();
  } catch {
    return out;
  }
  await Promise.all(userIds.map(async (id) => {
    const { data, error } = await admin.auth.admin.getUserById(id);
    const user = error ? null : data?.user ?? null;
    out.set(id, { state: activationState(user), invitedAt: user?.invited_at ?? null });
  }));
  return out;
}

function ActivationBadge({ state, t }: { state: ActivationState; t: Messages<typeof schoolPeople.en>["teachers"] }) {
  const tone = state === "activated" ? "bg-leaf-50 text-leaf-700" : state === "pending" ? "bg-gold-50 text-gold-700" : "bg-canvas text-ink-muted";
  return <span className={`rounded-full px-3 py-1 text-xs font-medium ${tone}`} data-activation={state}>{t.activation[state]}</span>;
}

function CreateTeacher({ schoolId, classes, isOwner, t }: { schoolId: string; classes: { id: string; name: string }[]; isOwner: boolean; t: Messages<typeof schoolPeople.en>["teachers"] }) {
  return (
    <section aria-labelledby="create-teacher" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-xl font-medium text-ink" id="create-teacher">{t.createTitle}</h2>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        {t.createNote}
      </p>
      <form action={createSchoolTeacherAccount} className="mt-4 grid gap-4 sm:grid-cols-2">
        <input name="schoolId" type="hidden" value={schoolId} />
        <label className="text-sm text-ink-soft">{t.fullName}
          <input autoComplete="off" className="nb-input mt-1 font-normal" maxLength={80} name="displayName" required />
        </label>
        <label className="text-sm text-ink-soft">{t.workEmail}
          <input autoComplete="off" className="nb-input mt-1 font-normal" dir="ltr" maxLength={254} name="email" required type="email" />
        </label>
        <label className="text-sm text-ink-soft">{t.roleInSchool}
          <select className="nb-input mt-1 font-normal" defaultValue="teacher" name="schoolRole">
            <option value="teacher">{t.roles.teacher}</option>
            {isOwner ? <option value="admin">{t.adminOption}</option> : null}
          </select>
        </label>
        <fieldset className="text-sm text-ink-soft sm:col-span-2">
          <legend>{t.classesToTeach}</legend>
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
            <p className="mt-1 text-ink-muted">{t.noClasses}</p>
          )}
        </fieldset>
        <div className="sm:col-span-2">
          <button className={buttonClasses("primary")} type="submit">{t.createAccount}</button>
        </div>
      </form>
    </section>
  );
}