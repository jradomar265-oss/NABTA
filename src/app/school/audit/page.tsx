import { Alert, Card, EmptyState } from "@/components/ui";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n } from "@/i18n/server";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string }>;
type Entry = { happened_at: string; actor_name: string; subject_name: string | null; event: string; detail: string | null };

export default async function SchoolAuditPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const { data, error } = await supabase.rpc("school_audit_log", { p_school_id: context.school.id, p_limit: 200 });
  const entries = (data ?? []) as Entry[];
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.audit;

  return (
    <SchoolFrame context={context} title={t.title}>
      {error ? <Alert tone="error">{t.loadFailed}</Alert> : entries.length === 0 ? <EmptyState title={t.none} /> : (
        <Card as="section" className="px-5">
          <ul className="divide-y divide-line">
            {entries.map((entry, index) => (
              <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm" key={`${entry.happened_at}-${index}`}>
                <p className="text-ink">
                  {/* The event and its detail are built by the database (school_audit_log) and are shown as recorded. */}
                  {entry.subject_name ? <><span className="font-semibold">{entry.subject_name}</span>{m.nameSeparator}</> : null}<span dir="auto">{entry.event}{entry.detail ? ` (${entry.detail})` : ""}</span>
                  <span className="text-ink-muted">{fmt.fill(t.by, { name: entry.actor_name })}</span>
                </p>
                <time className="text-xs text-ink-muted" dateTime={entry.happened_at}>
                  {fmt.fill(t.utc, { time: fmt.date(entry.happened_at, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) })}
                </time>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </SchoolFrame>
  );
}
