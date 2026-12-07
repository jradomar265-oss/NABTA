import Link from "next/link";
import { notFound } from "next/navigation";

import { buildClassPlans, resolvePlanStep } from "@/app/actions/plans";
import { Alert, buttonClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { requireRole } from "@/lib/auth/require-role";
import { loadClassroomMastery } from "@/lib/learning/mastery";
import { loadBankStatuses, loadClassPlans, STEP_LABELS, type StepStatus } from "@/lib/learning/plans";
import { teacherMastery } from "@/i18n/messages/teacher-mastery";
import { getI18n } from "@/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import { taughtClasses } from "@/lib/teacher/taught-classes";

export const dynamic = "force-dynamic";

type Params = Promise<{ classroomId: string }>;
type SearchParams = Promise<{ built?: string; error?: string; notice?: string }>;

const STEP_STYLE: Record<StepStatus, string> = {
  active: "bg-turquoise-100 text-turquoise-700",
  queued: "bg-surface-muted text-ink-muted",
  mastered: "bg-plant-100 text-plant-700",
  needs_teacher: "bg-danger-700/10 text-danger-700",
};

/** Every student's own plan: the objectives they have not mastered, at most 3 at a time, with the hint for their mistake. */
export default async function ClassPlansPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("teacher");
  const { classroomId } = await params;
  const query = await searchParams;
  const { m, fmt, locale } = await getI18n(teacherMastery);
  const t = m.plans;
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id, name")
    .eq("id", classroomId)
    .or(await taughtClasses(supabase, user.id))
    .maybeSingle();
  if (!classroom) notFound();

  const [plans, mastery, names] = await Promise.all([
    loadClassPlans(supabase, classroomId),
    loadClassroomMastery(supabase, classroomId),
    loadClassroomStudentNames(supabase, [classroomId]),
  ]);
  const cells = mastery.ok ? mastery.cells : [];
  const nameOf = (studentId: string) =>
    (names.ok ? names.byStudentId.get(studentId) : undefined) ?? cells.find((cell) => cell.studentId === studentId)?.studentName ?? m.student;

  // Objectives where some student needs help but no approved bank exists yet.
  const needing = cells.filter((cell) => cell.status === "gap" || cell.status === "developing");
  const banks = await loadBankStatuses(supabase, [...new Set(needing.map((cell) => cell.objectiveId))]);
  const waiting = [...new Map(needing.filter((cell) => banks.get(cell.objectiveId) !== "approved").map((cell) => [cell.objectiveId, cell])).values()]
    .map((cell) => ({ ...cell, students: new Set(needing.filter((other) => other.objectiveId === cell.objectiveId).map((other) => other.studentId)).size, bank: banks.get(cell.objectiveId) ?? null }));

  const list = plans.ok ? [...plans.plans].sort((a, b) => nameOf(a.studentId).localeCompare(nameOf(b.studentId))) : [];
  const [created, added] = (query.built ?? "").split(".").map(Number);

  return (
    <section className="max-w-6xl">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href={`/teacher/classrooms/${classroomId}`}>
        <Icon name="arrow-left" size={16} />
        <span dir="auto">{classroom.name}</span>
      </Link>
      <h1 className="s-title mt-1">{t.title}</h1>
      <p className="mt-2 max-w-[68ch] text-base leading-7 text-ink-soft">
        {fmt.rich(t.intro, {
          link: (chunk) => <Link className="text-plant-700 underline underline-offset-4" href={`/teacher/classrooms/${classroomId}/mastery`}>{chunk}</Link>,
        })}
      </p>

      {query.error ? <Alert className="mt-4" tone="error">{query.error}</Alert> : null}
      {query.notice === "flag-resolved" ? <Alert className="mt-4" tone="success">{t.flagResolved}</Alert> : null}
      {query.built !== undefined && Number.isFinite(created) ? (
        <Alert className="mt-4" tone="success">
          {created || added
            ? fmt.fill(t.built, { plans: fmt.plural(t.plansCount, created), steps: fmt.plural(t.stepsCount, added) })
            : t.upToDate}
        </Alert>
      ) : null}

      <form action={buildClassPlans} className="mt-5 flex flex-wrap items-center gap-3">
        <input name="classroomId" type="hidden" value={classroomId} />
        <PendingSubmitButton className={buttonClasses("primary")} pendingLabel={t.building}>
          {list.length ? t.update : t.build}
        </PendingSubmitButton>
        <p className="text-sm text-ink-muted">{t.buildHint}</p>
      </form>

      {waiting.length ? (
        <section aria-labelledby="waiting" className="mt-8 rounded-2xl border border-gold-300 bg-gold-50 p-5 sm:p-6">
          <h2 className="t-section" id="waiting">{t.waitingTitle}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t.waitingIntro}</p>
          <ul className="mt-4 divide-y divide-gold-300/60 border-t border-gold-300/60">
            {waiting.map((cell) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={cell.objectiveId}>
                <span className="min-w-0 flex-1 text-sm leading-6 text-ink">
                  <span className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                    <span dir="auto">{cell.lessonTitle}</span>
                    <span className="tabular-nums">{fmt.plural(t.students, cell.students)}</span>
                  </span>
                  {cell.objectiveStatement}
                </span>
                <Link className={buttonClasses("secondary", "sm")} href={`/teacher/banks/${cell.objectiveId}?from=${classroomId}`}>
                  {cell.bank === "draft" ? t.reviewDraftBank : t.openBank}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!plans.ok ? (
        <Alert className="mt-6" tone="error">{t.loadError}</Alert>
      ) : list.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6">
          <h2 className="t-section">{t.noPlans}</h2>
          <p className="mt-1 max-w-[60ch] text-sm leading-6 text-ink-muted">
            {t.noPlansBody}
          </p>
        </div>
      ) : (
        <ul className="mt-8 grid items-start gap-5 lg:grid-cols-2">
          {list.map((plan) => (
            <li className="overflow-hidden rounded-2xl border border-line bg-surface" key={plan.id}>
              <h2 className="border-b border-line px-5 py-4 text-lg font-semibold text-ink" dir="auto">{nameOf(plan.studentId)}</h2>
              <ol className="divide-y divide-line">
                {plan.steps.map((step) => (
                  <li className={`px-5 py-4 ${step.status === "needs_teacher" ? "border-s-4 border-s-danger-500 bg-danger-50/60" : ""}`} key={step.id}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${STEP_STYLE[step.status]}`}>{STEP_LABELS[locale][step.status]}</span>
                      <span className="text-sm text-ink-muted" dir="auto">{step.lessonTitle}</span>
                    </div>
                    <p className="mt-2 text-base font-medium leading-6 text-ink" dir="auto">{step.objectiveStatement}</p>
                    <p className="mt-1 text-sm tabular-nums text-ink-muted">
                      {fmt.fill(step.startStatus === "gap" ? t.startedGap : t.startedDeveloping, { percent: fmt.percent(step.startAccuracy / 100, 2) })}
                    </p>
                    {step.misconception || step.hint ? (
                      <dl className="mt-3 grid gap-1.5 text-sm leading-6 text-ink-soft">
                        {step.misconception ? (
                          <div><dt className="inline font-semibold text-ink">{t.theirMistake}</dt> <dd className="inline" dir="auto">{step.misconception}</dd></div>
                        ) : null}
                        {step.hint ? (
                          <div><dt className="inline font-semibold text-ink">{t.hintTheyGet}</dt> <dd className="inline" dir="auto">{step.hint}</dd></div>
                        ) : null}
                      </dl>
                    ) : null}
                    {step.status !== "queued" ? (
                      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-ink-muted">
                        <span>{fmt.fill(t.practice, { result: step.practiceAnswers ? fmt.fill(t.practiceRight, { right: fmt.number(step.practiceRight), answers: fmt.number(step.practiceAnswers) }) : t.practiceNotStarted })}</span>
                        <span>
                          {step.status === "mastered"
                            ? step.resolvedAt ? t.masteredWithYou : fmt.fill(t.masteredRound, { n: fmt.number(step.checkRounds) })
                            : step.status === "needs_teacher"
                              ? t.missedBoth
                              : step.checkRounds
                                ? t.missedRound1
                                : t.noCheck}
                        </span>
                      </p>
                    ) : null}
                    {step.status === "needs_teacher" ? (
                      <form action={resolvePlanStep} className="mt-4">
                        <input name="stepId" type="hidden" value={step.id} />
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <p className="text-sm font-medium leading-6 text-danger-700">
                          {step.flaggedAt ? fmt.fill(t.waitingSince, { date: fmt.date(step.flaggedAt, { day: "numeric", month: "short" }) }) : t.waitingForYou}
                        </p>
                        <PendingSubmitButton className={buttonClasses("secondary", "sm", "mt-2")} pendingLabel={t.saving}>
                          {t.markMastered}
                        </PendingSubmitButton>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
