import { buttonClasses } from "@/components/ui";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolAnalytics } from "@/i18n/messages/school-analytics";
import { getMessages } from "@/i18n/server";
import { loadSchool } from "@/lib/schools/load";
import { loadSchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string }>;

export default async function SchoolReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context) return <NoSchool />;
  const { supabase, context } = loaded;
  const t = (await getMessages(schoolAnalytics)).reports;
  const overview = context.canManage ? await loadSchoolOverview(supabase, context.school.id) : null;
  const compares = !context.canManage || Boolean(overview?.plan_active && overview.features.includes("cross_class_reports"));

  const reports = [
    ...(context.canManage ? [{ type: "summary", title: t.summary, note: t.summaryNote, open: true }] : []),
    { type: "students", title: t.students, note: context.canManage ? t.studentsManager : t.studentsTeacher, open: true },
    { type: "classes", title: t.classes, note: compares ? t.classesNote : t.growthOnly, open: compares },
  ];

  return (
    <SchoolFrame context={context} title={t.title}>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-5 sm:px-6">
        {reports.map((report) => (
          <li className="flex flex-wrap items-center justify-between gap-4 py-5" key={report.type}>
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-base font-semibold text-ink">{report.title}</h2>
              <p className="text-sm text-ink-muted">{report.note}</p>
            </div>
            {report.open
              ? <a className={buttonClasses("secondary")} href={`/school/report?school=${context.school.id}&type=${report.type}`}>{t.download}</a>
              : <span className="text-sm text-ink-muted">{t.notInPlan}</span>}
          </li>
        ))}
      </ul>
    </SchoolFrame>
  );
}
