import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, buttonClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import type { Messages } from "@/i18n/define";
import { ClassComparison } from "@/features/schools/class-comparison";
import { OperatorPanel } from "@/features/schools/operator-panel";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { SchoolInvitations } from "@/features/schools/school-invitations";
import { StatStrip } from "@/features/teacher-analytics/components/stat-strip";
import { GettingStarted, type StartStep } from "@/features/teacher-studio/components/getting-started";
import { findPlan } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import type { Formatter } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { schoolOverview } from "@/i18n/messages/school-overview";
import { getI18n, getMessages } from "@/i18n/server";
import { loadSchoolOverview, type SchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;

const WARNING_DAYS = 30;

type SchoolOverviewText = Messages<typeof schoolOverview.en>;

export default async function SchoolPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded) return <NoSchool />;
  const { supabase, context } = loaded;
  const { m } = await getI18n(schoolOverview);
  const { data: isOperator } = await supabase.rpc("is_school_operator");
  const operator = isOperator === true ? <OperatorPanel supabase={supabase} /> : null;

  if (!context) {
    return (
      <div className="space-y-6">
        <h1 className="t-page text-ink">{m.page.workspace}</h1>
        {params.error ? <Alert tone="error">{params.error}</Alert> : null}
        {params.notice ? <Alert tone="success">{params.notice}</Alert> : null}
        <SchoolInvitations supabase={supabase} />
        <NoSchool />
        {operator}
      </div>
    );
  }

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title={m.page.title}>
      {context.canManage
        ? <ManagerOverview schoolId={context.school.id} supabase={supabase} />
        : <ClassComparison schoolId={context.school.id} supabase={supabase} />}
      {operator}
    </SchoolFrame>
  );
}

/** Things a school leader should act on, most serious first. */
function attention(overview: SchoolOverview, link: (page: string) => string, t: SchoolOverviewText["page"], fmt: Formatter, separator: string) {
  const items: { text: string; action: string; href: string }[] = [];
  if (!overview.plan) {
    items.push({ text: t.noPlan, action: t.seePlans, href: link("subscription") });
  } else if (!overview.plan_active) {
    items.push({ text: t.planEnded, action: t.openSubscription, href: link("subscription") });
  } else if (overview.valid_until && Date.parse(overview.valid_until) - new Date().getTime() < WARNING_DAYS * 86_400_000) {
    items.push({ text: fmt.fill(t.planEndsOn, { date: fmt.date(overview.valid_until) }), action: t.openSubscription, href: link("subscription") });
  }
  const orphans = overview.classes_without_teacher;
  if (orphans.length > 0) {
    items.push({
      text: fmt.plural(t.noTeacher, orphans.length, { names: orphans.join(separator) }),
      action: t.chooseTeacher,
      href: link("classes"),
    });
  }
  // Above the limit is covered by the plan notice (PlanOverageNotice); here only "exactly full".
  if (overview.max_teachers !== null && overview.teachers === overview.max_teachers) {
    items.push({ text: t.teachersFull, action: t.openSubscription, href: link("subscription") });
  }
  if (overview.max_classes !== null && overview.classes === overview.max_classes) {
    items.push({ text: t.classesFull, action: t.openSubscription, href: link("subscription") });
  }
  if (overview.pending_invitations > 0) {
    items.push({
      text: fmt.plural(t.pendingInvitations, overview.pending_invitations),
      action: t.seeInvitations,
      href: link("invitations"),
    });
  }
  return items;
}

async function ManagerOverview({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const { m, fmt } = await getI18n(schoolOverview);
  const c = await getMessages(common);
  const t = m.page;
  const pct = (value: number | null) => (value === null ? "–" : fmt.percent(value / 100, 2));
  const overview = await loadSchoolOverview(supabase, schoolId);
  if (!overview) return <Alert tone="error">{t.loadFailed}</Alert>;
  const link = (page: string) => `/school/${page}?school=${schoolId}`;
  const items = attention(overview, link, t, fmt, m.nameSeparator);
  const plan = findPlan(overview.plan);
  const has = (feature: string) => overview.plan_active && overview.features.includes(feature);
  const steps: StartStep[] = [
    { label: t.steps.choosePlan, done: overview.plan_active, href: link("subscription") },
    { label: t.steps.addTeachers, done: overview.teachers > 0, href: link("teachers") },
    { label: t.steps.openClass, done: overview.classes > 0, href: link("classes") },
    { label: t.steps.everyClassTeacher, done: overview.classes > 0 && overview.classes_without_teacher.length === 0, href: link("classes") },
    { label: t.steps.enroll, done: overview.students > 0, href: link("students") },
    { label: t.steps.assign, done: overview.assigned_lessons > 0, href: link("assignments") },
  ];
  // Scale: one more step for each Scale feature, ticked from what teachers actually did.
  if (has("school_intelligence")) {
    const { data } = await supabase.rpc("school_adoption", { p_school_id: schoolId, p_days: 180 });
    const used = (data as { analyses_run: number; interventions_approved: number; follow_ups_measured: number }[] | null)?.[0];
    steps.push(
      { label: t.steps.analysis, done: Number(used?.analyses_run ?? 0) > 0, href: "/help#axis" },
      { label: t.steps.approve, done: Number(used?.interventions_approved ?? 0) > 0, href: "/help#axis" },
      { label: t.steps.followUp, done: Number(used?.follow_ups_measured ?? 0) > 0, href: "/help#axis" },
      { label: t.steps.active, done: overview.active_students > 0, href: link("analytics") },
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: t.totals.students, value: overview.students, max: null, page: "students" },
          { label: t.totals.teachers, value: overview.teachers, max: overview.max_teachers, page: "teachers" },
          { label: t.totals.classes, value: overview.classes, max: overview.max_classes, page: "classes" },
        ].map((total) => (
          <Link className="press rounded-xl border border-line bg-surface p-5 hover:border-plant-600" href={link(total.page)} key={total.page}>
            <span className="block text-sm text-ink-soft">{total.label}</span>
            <span className="mt-2 block text-4xl font-medium tabular-nums text-ink">{fmt.number(total.value)}</span>
            <span className="mt-2 block text-sm text-ink-muted">{total.max === null ? t.totals.activeMembers : fmt.fill(t.totals.ofPlan, { max: fmt.number(total.max) })}</span>
          </Link>
        ))}
        <Link className="press rounded-xl bg-forest-700 p-5 text-white hover:bg-forest-800" href={link("subscription")}>
          <span className="block text-sm text-white/85">{t.totals.plan}</span>
          <span className="mt-2 block text-4xl font-medium">{plan?.name ?? c.states.none}</span>
          <span className="mt-2 block text-sm text-white/85">
            {!plan ? t.totals.choosePlan : overview.valid_until ? fmt.fill(overview.plan_active ? t.totals.until : t.totals.ended, { date: fmt.date(overview.valid_until) }) : t.totals.noEndDate}
          </span>
        </Link>
      </div>

      {items.length > 0 ? (
        <section aria-labelledby="attention" className="rounded-xl border border-gold-500 bg-gold-50 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink" id="attention">{t.attention}</h2>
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

      <GettingStarted
        guide={{ href: "/help#schools", label: t.guide }}
        note={has("school_intelligence") ? t.scaleNote : undefined}
        steps={steps}
        title={t.setup}
      />

      <section aria-labelledby="learning">
        <h2 className="t-section mb-3" id="learning">{t.learning}</h2>
        <StatStrip
          stats={[
            { label: t.stats.active, value: overview.active_students, note: t.stats.activeNote },
            { label: t.stats.assigned, value: overview.assigned_lessons, note: t.stats.assignedNote },
            { label: t.stats.studied, value: pct(overview.study_rate), note: t.stats.studiedNote },
            { label: t.stats.score, value: pct(overview.average_score), note: t.stats.scoreNote },
          ]}
        />
      </section>

      {overview.features.includes("cross_class_reports") && overview.plan_active ? (
        <>
          <ClassComparison schoolId={schoolId} supabase={supabase} />
          <Link className={buttonClasses("secondary")} href={link("analytics")}>{t.openAnalytics}</Link>
        </>
      ) : null}
    </>
  );
}
