import Link from "next/link";
import { notFound } from "next/navigation";

import { buildClassPlans, resolvePlanStep } from "@/app/actions/plans";
import { Alert, buttonClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { requireRole } from "@/lib/auth/require-role";
import { loadClassroomMastery } from "@/lib/learning/mastery";
import { loadBankStatuses, loadClassPlans, STEP_LABEL, type StepStatus } from "@/lib/learning/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import { taughtClasses } from "@/lib/teacher/taught-classes";

export const dynamic = "force-dynamic";

type Params = Promise<{ classroomId: string }>;
type SearchParams = Promise<{ built?: string; error?: string; notice?: string }>;

const sinceDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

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
    (names.ok ? names.byStudentId.get(studentId) : undefined) ?? cells.find((cell) => cell.studentId === studentId)?.studentName ?? "Student";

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
        {classroom.name}
      </Link>
      <h1 className="s-title mt-1">Individual plans</h1>
      <p className="mt-2 max-w-[68ch] text-base leading-7 text-ink-soft">
        Each student works on the objectives they have not mastered yet, weakest first and at most 3 at a time.
        Plans are built from the <Link className="text-plant-700 underline underline-offset-4" href={`/teacher/classrooms/${classroomId}/mastery`}>mastery map</Link> and
        the practice banks you approved. No AI runs here.
      </p>

      {query.error ? <Alert className="mt-4" tone="error">{query.error}</Alert> : null}
      {query.notice === "flag-resolved" ? <Alert className="mt-4" tone="success">Marked as mastered. If the student has another objective waiting, it has started.</Alert> : null}
      {query.built !== undefined && Number.isFinite(created) ? (
        <Alert className="mt-4" tone="success">
          {created || added
            ? `${created} new plan${created === 1 ? "" : "s"}, ${added} step${added === 1 ? "" : "s"} added.`
            : "Every plan is already up to date."}
        </Alert>
      ) : null}

      <form action={buildClassPlans} className="mt-5 flex flex-wrap items-center gap-3">
        <input name="classroomId" type="hidden" value={classroomId} />
        <PendingSubmitButton className={buttonClasses("primary")} pendingLabel="Building…">
          {list.length ? "Update the plans" : "Build the plans"}
        </PendingSubmitButton>
        <p className="text-sm text-ink-muted">Adds new gaps to each plan. It never removes a step a student is working on.</p>
      </form>

      {waiting.length ? (
        <section aria-labelledby="waiting" className="mt-8 rounded-2xl border border-gold-300 bg-gold-50 p-5 sm:p-6">
          <h2 className="t-section" id="waiting">Waiting for a practice bank</h2>
          <p className="mt-1 text-sm text-ink-soft">These objectives cannot go into plans until their bank is approved.</p>
          <ul className="mt-4 divide-y divide-gold-300/60 border-t border-gold-300/60">
            {waiting.map((cell) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={cell.objectiveId}>
                <span className="min-w-0 flex-1 text-sm leading-6 text-ink">
                  <span className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                    <span>{cell.lessonTitle}</span>
                    <span className="tabular-nums">{cell.students} student{cell.students === 1 ? "" : "s"}</span>
                  </span>
                  {cell.objectiveStatement}
                </span>
                <Link className={buttonClasses("secondary", "sm")} href={`/teacher/banks/${cell.objectiveId}?from=${classroomId}`}>
                  {cell.bank === "draft" ? "Review the draft bank" : "Open the practice bank"}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!plans.ok ? (
        <Alert className="mt-6" tone="error">The plans could not be loaded. Try again in a moment.</Alert>
      ) : list.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6">
          <h2 className="t-section">No plans yet</h2>
          <p className="mt-1 max-w-[60ch] text-sm leading-6 text-ink-muted">
            A plan starts when a student has a gap or a developing objective whose practice bank you approved. Build the plans once banks are approved.
          </p>
        </div>
      ) : (
        <ul className="mt-8 grid items-start gap-5 lg:grid-cols-2">
          {list.map((plan) => (
            <li className="overflow-hidden rounded-2xl border border-line bg-surface" key={plan.id}>
              <h2 className="border-b border-line px-5 py-4 text-lg font-semibold text-ink">{nameOf(plan.studentId)}</h2>
              <ol className="divide-y divide-line">
                {plan.steps.map((step) => (
                  <li className={`px-5 py-4 ${step.status === "needs_teacher" ? "border-s-4 border-s-danger-500 bg-danger-50/60" : ""}`} key={step.id}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${STEP_STYLE[step.status]}`}>{STEP_LABEL[step.status]}</span>
                      <span className="text-sm text-ink-muted">{step.lessonTitle}</span>
                    </div>
                    <p className="mt-2 text-base font-medium leading-6 text-ink">{step.objectiveStatement}</p>
                    <p className="mt-1 text-sm tabular-nums text-ink-muted">
                      Started {step.startStatus === "gap" ? "with a gap" : "developing"} at {step.startAccuracy}%
                    </p>
                    {step.misconception || step.hint ? (
                      <dl className="mt-3 grid gap-1.5 text-sm leading-6 text-ink-soft">
                        {step.misconception ? (
                          <div><dt className="inline font-semibold text-ink">Their mistake:</dt> <dd className="inline">{step.misconception}</dd></div>
                        ) : null}
                        {step.hint ? (
                          <div><dt className="inline font-semibold text-ink">Hint they get:</dt> <dd className="inline">{step.hint}</dd></div>
                        ) : null}
                      </dl>
                    ) : null}
                    {step.status !== "queued" ? (
                      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-ink-muted">
                        <span>Practice: {step.practiceAnswers ? `${step.practiceRight} of ${step.practiceAnswers} right` : "not started"}</span>
                        <span>
                          {step.status === "mastered"
                            ? step.resolvedAt ? "mastered after going through it with you" : `mastered in check round ${step.checkRounds}`
                            : step.status === "needs_teacher"
                              ? "missed both mastery checks"
                              : step.checkRounds
                                ? "missed check round 1"
                                : "no check yet"}
                        </span>
                      </p>
                    ) : null}
                    {step.status === "needs_teacher" ? (
                      <form action={resolvePlanStep} className="mt-4">
                        <input name="stepId" type="hidden" value={step.id} />
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <p className="text-sm font-medium leading-6 text-danger-700">
                          Waiting for you{step.flaggedAt ? ` since ${sinceDate(step.flaggedAt)}` : ""}. Go through it together, then mark it here.
                        </p>
                        <PendingSubmitButton className={buttonClasses("secondary", "sm", "mt-2")} pendingLabel="Saving…">
                          We went through it: mark as mastered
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
