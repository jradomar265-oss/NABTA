import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, buttonClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { ClassComparison } from "@/features/schools/class-comparison";
import { OperatorPanel } from "@/features/schools/operator-panel";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { SchoolInvitations } from "@/features/schools/school-invitations";
import { StatStrip } from "@/features/teacher-analytics/components/stat-strip";
import { findPlan } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import { day, loadSchoolOverview, percent, type SchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;

const WARNING_DAYS = 30;

export default async function SchoolPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded) return <NoSchool />;
  const { supabase, context } = loaded;
  const { data: isOperator } = await supabase.rpc("is_school_operator");
  const operator = isOperator === true ? <OperatorPanel supabase={supabase} /> : null;

  if (!context) {
    return (
      <div className="space-y-6">
        <h1 className="t-page text-ink">School workspace</h1>
        {params.error ? <Alert tone="error">{params.error}</Alert> : null}
        {params.notice ? <Alert tone="success">{params.notice}</Alert> : null}
        <SchoolInvitations supabase={supabase} />
        <NoSchool />
        {operator}
      </div>
    );
  }

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title="School overview">
      {context.canManage
        ? <ManagerOverview schoolId={context.school.id} supabase={supabase} />
        : <ClassComparison schoolId={context.school.id} supabase={supabase} />}
      {operator}
    </SchoolFrame>
  );
}

/** Things a school leader should act on, most serious first. */
function attention(overview: SchoolOverview, link: (page: string) => string) {
  const items: { text: string; action: string; href: string }[] = [];
  if (!overview.plan) {
    items.push({ text: "This school has no plan yet, so nobody new can be added.", action: "See plans", href: link("subscription") });
  } else if (!overview.plan_active) {
    items.push({ text: "The plan has ended. Members keep their access, but nobody new can be added.", action: "Open subscription", href: link("subscription") });
  } else if (overview.valid_until && Date.parse(overview.valid_until) - new Date().getTime() < WARNING_DAYS * 86_400_000) {
    items.push({ text: `The plan ends on ${day(overview.valid_until)}.`, action: "Open subscription", href: link("subscription") });
  }
  const orphans = overview.classes_without_teacher;
  if (orphans.length > 0) {
    items.push({
      text: `${orphans.join(", ")} ${orphans.length === 1 ? "has" : "have"} no active teacher.`,
      action: "Choose a teacher",
      href: link("classes"),
    });
  }
  if (overview.max_teachers !== null && overview.teachers >= overview.max_teachers) {
    items.push({ text: "Every teacher place in the plan is used.", action: "Open subscription", href: link("subscription") });
  }
  if (overview.max_classes !== null && overview.classes >= overview.max_classes) {
    items.push({ text: "Every class in the plan is used.", action: "Open subscription", href: link("subscription") });
  }
  if (overview.pending_invitations > 0) {
    items.push({
      text: `${overview.pending_invitations} invitation${overview.pending_invitations === 1 ? " is" : "s are"} waiting for an answer.`,
      action: "See invitations",
      href: link("invitations"),
    });
  }
  return items;
}

async function ManagerOverview({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const overview = await loadSchoolOverview(supabase, schoolId);
  if (!overview) return <Alert tone="error">The school overview could not be loaded.</Alert>;
  const link = (page: string) => `/teacher/school/${page}?school=${schoolId}`;
  const items = attention(overview, link);
  const plan = findPlan(overview.plan);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: "Students", value: overview.students, max: null, page: "students" },
          { label: "Teachers", value: overview.teachers, max: overview.max_teachers, page: "teachers" },
          { label: "Classes", value: overview.classes, max: overview.max_classes, page: "classes" },
        ].map((total) => (
          <Link className="press rounded-xl border border-line bg-surface p-5 hover:border-plant-600" href={link(total.page)} key={total.page}>
            <span className="block text-sm text-ink-soft">{total.label}</span>
            <span className="mt-2 block text-4xl font-medium tabular-nums text-ink">{total.value}</span>
            <span className="mt-2 block text-sm text-ink-muted">{total.max === null ? "Active members" : `of ${total.max} in your plan`}</span>
          </Link>
        ))}
        <Link className="press rounded-xl bg-forest-700 p-5 text-white hover:bg-forest-800" href={link("subscription")}>
          <span className="block text-sm text-white/85">Plan</span>
          <span className="mt-2 block text-4xl font-medium">{plan?.name ?? "None"}</span>
          <span className="mt-2 block text-sm text-white/85">
            {!plan ? "Choose a plan" : overview.valid_until ? `${overview.plan_active ? "Until" : "Ended"} ${day(overview.valid_until)}` : "No end date"}
          </span>
        </Link>
      </div>

      {items.length > 0 ? (
        <section aria-labelledby="attention" className="rounded-xl border border-gold-500 bg-gold-50 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink" id="attention">Needs your attention</h2>
          <ul className="mt-2 divide-y divide-gold-300">
            {items.map((item) => (
              <li className="flex flex-wrap items-center justify-between gap-x-4 py-2 text-sm text-ink" key={item.text}>
                <span className="min-w-0 flex-1 basis-64">{item.text}</span>
                <Link className="inline-flex min-h-11 items-center gap-2 font-semibold text-plant-700 hover:underline" href={item.href}>
                  {item.action}<Icon name="arrow-right" size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="learning">
        <h2 className="t-section mb-3" id="learning">How the school is learning</h2>
        <StatStrip
          stats={[
            { label: "Active students", value: overview.active_students, note: "Last 7 days" },
            { label: "Lessons assigned", value: overview.assigned_lessons, note: "In open classes" },
            { label: "Lessons studied", value: percent(overview.study_rate), note: "Of all lessons given to students" },
            { label: "Average best score", value: percent(overview.average_score), note: "On lesson challenges" },
          ]}
        />
      </section>

      {overview.features.includes("cross_class_reports") && overview.plan_active ? (
        <>
          <ClassComparison schoolId={schoolId} supabase={supabase} />
          <Link className={buttonClasses("secondary")} href={link("analytics")}>Open analytics</Link>
        </>
      ) : null}
    </>
  );
}
