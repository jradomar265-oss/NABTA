import { cancelSchoolInvitation, inviteSchoolMembers } from "@/app/actions/school-admin";
import { Badge, buttonClasses, Card, EmptyState, Field, Input, inputClasses, SectionHeader } from "@/components/ui";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type Invitation = { id: string; email: string; school_role: string; status: string; expires_at: string };

const TONES = { pending: "amber", accepted: "fresh", declined: "danger", cancelled: "neutral", expired: "neutral" } as const;

export default async function SchoolInvitationsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;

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
    <SchoolFrame context={context} error={params.error} notice={params.notice} title="Invitations">
      <Card as="section" className="p-5">
        <SectionHeader
          description="NABTA does not send emails. People see the invitation when they sign in with the invited address, and choose whether to join."
          title="Invite people"
        />
        <form action={inviteSchoolMembers} className="mt-5 grid gap-4 sm:grid-cols-2">
          <input name="schoolId" type="hidden" value={context.school.id} />
          <Field htmlFor="schoolRole" label="They are">
            <select className={inputClasses} defaultValue="student" id="schoolRole" name="schoolRole">
              <option value="student">Students</option>
              <option value="teacher">Teachers</option>
            </select>
          </Field>
          <Field hint="Students only" htmlFor="classroomId" label="Add to class">
            <select className={inputClasses} defaultValue="" id="classroomId" name="classroomId">
              <option value="">No class yet</option>
              {(classrooms ?? []).map((classroom) => <option key={classroom.id as string} value={classroom.id as string}>{classroom.name as string}</option>)}
            </select>
          </Field>
          <Field className="sm:col-span-2" hint="Separate addresses with commas, spaces or new lines." htmlFor="emails" label="Email addresses">
            <textarea className={`${inputClasses} py-2`} id="emails" name="emails" rows={4} />
          </Field>
          <Field hint="Any column order. Only email addresses are read." htmlFor="file" label="Or import a CSV file">
            <Input accept=".csv,text/csv,text/plain" className="py-2" id="file" name="file" type="file" />
          </Field>
          <button className={buttonClasses("lime", "md", "sm:self-end sm:justify-self-start")} type="submit">Create invitations</button>
        </form>
      </Card>

      {invitations.length === 0 ? <EmptyState title="No invitations yet" /> : (
        <Card as="section" className="px-5">
          <ul className="divide-y divide-line">
            {invitations.map((invitation) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={invitation.id}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{invitation.email}</p>
                  <p className="text-xs text-ink-muted">{invitation.school_role}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={TONES[invitation.status]}>{invitation.status}</Badge>
                  {invitation.status === "pending" ? (
                    <form action={cancelSchoolInvitation}>
                      <input name="schoolId" type="hidden" value={context.school.id} />
                      <input name="invitationId" type="hidden" value={invitation.id} />
                      <button className={buttonClasses("secondary", "sm")} type="submit">Cancel</button>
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
