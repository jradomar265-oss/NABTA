import { cancelSchoolInvitation, inviteSchoolMembers } from "@/app/actions/school-admin";
import { Badge, buttonClasses, Card, EmptyState, Field, inputClasses, SectionHeader } from "@/components/ui";
import { CsvPreview } from "@/features/schools/csv-preview";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getMessages } from "@/i18n/server";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type Invitation = { id: string; email: string; school_role: string; status: string; expires_at: string };

const TONES = { pending: "amber", accepted: "fresh", declined: "danger", cancelled: "neutral", expired: "neutral" } as const;

export default async function SchoolInvitationsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const m = await getMessages(schoolPeople);
  const t = m.invitations;
  const roleLabel = (role: string) => (m.labels.role as Record<string, string>)[role] ?? role;

  const [{ data: classrooms }, { data: rows }] = await Promise.all([
    supabase.from("classrooms").select("id, name").eq("school_id", context.school.id).is("archived_at", null).order("name"),
    supabase.from("school_invitations").select("id, email, school_role, status, expires_at").eq("school_id", context.school.id).order("created_at", { ascending: false }).limit(200),
  ]);
  const now = new Date().toISOString();
  const invitations = ((rows ?? []) as Invitation[]).map((row) => ({
    ...row,
    status: (row.status === "pending" && row.expires_at < now ? "expired" : row.status) as keyof typeof TONES,
  }));

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title={t.title}>
      <Card as="section" className="p-5">
        <SectionHeader
          description={t.inviteNote}
          title={t.inviteTitle}
        />
        <form action={inviteSchoolMembers} className="mt-5 grid gap-4 sm:grid-cols-2">
          <input name="schoolId" type="hidden" value={context.school.id} />
          <Field htmlFor="schoolRole" label={t.theyAre}>
            <select className={inputClasses} defaultValue="student" id="schoolRole" name="schoolRole">
              <option value="student">{t.students}</option>
              <option value="teacher">{t.teachers}</option>
            </select>
          </Field>
          <Field hint={t.studentsOnly} htmlFor="classroomId" label={t.addToClass}>
            <select className={inputClasses} defaultValue="" id="classroomId" name="classroomId">
              <option value="">{t.noClassYet}</option>
              {(classrooms ?? []).map((classroom) => <option key={classroom.id as string} value={classroom.id as string}>{classroom.name as string}</option>)}
            </select>
          </Field>
          <Field className="sm:col-span-2" hint={t.emailsHint} htmlFor="emails" label={t.emails}>
            <textarea className={`${inputClasses} py-2`} dir="ltr" id="emails" name="emails" rows={4} />
          </Field>
          <Field hint={t.csvHint} htmlFor="file" label={t.importCsv}>
            <CsvPreview />
          </Field>
          <button className={buttonClasses("lime", "md", "sm:self-end sm:justify-self-start")} type="submit">{t.create}</button>
        </form>
      </Card>

      {invitations.length === 0 ? <EmptyState title={t.none} /> : (
        <Card as="section" className="px-5">
          <ul className="divide-y divide-line">
            {invitations.map((invitation) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={invitation.id}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink"><span className="ltr-value">{invitation.email}</span></p>
                  <p className="text-xs text-ink-muted">{roleLabel(invitation.school_role)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={TONES[invitation.status]}>{m.labels.invitation[invitation.status]}</Badge>
                  {invitation.status === "pending" ? (
                    <form action={cancelSchoolInvitation}>
                      <input name="schoolId" type="hidden" value={context.school.id} />
                      <input name="invitationId" type="hidden" value={invitation.id} />
                      <button className={buttonClasses("secondary", "sm")} type="submit">{t.cancel}</button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </SchoolFrame>
  );
}
