import Link from "next/link";
import { notFound } from "next/navigation";

import { decideOnPractice } from "@/app/actions/follow-up-agent";
import { Alert, buttonClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { LiveRefresh } from "@/features/follow-up-agent/live-refresh";
import { DECISION_TITLE, FAILURE, type RunRow } from "@/features/follow-up-agent/outcome";
import type { AgentStep, FollowUpOutcome } from "@/lib/agent/follow-up/run";
import { practiceHash, STALE_AFTER_MS } from "@/lib/agent/follow-up/server";
import { requireRole } from "@/lib/auth/require-role";
import type { PlanSummary } from "@/lib/learning/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Params = Promise<{ runId: string }>;
type SearchParams = Promise<{ error?: string; notice?: string }>;
type Event = { seq: number; type: "begin" | "step" | "result"; payload: unknown };
type ActivityQuestion = { id: string; position: number; prompt: string; options: string[]; answer_keys: { correct_index: number; explanation: string | null } | { correct_index: number; explanation: string | null }[] | null };
type Activity = { id: string; kind: "practice" | "follow_up"; questions: ActivityQuestion[] };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function FollowUpRunPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const profile = await requireRole("teacher");
  const { runId } = await params;
  const query = await searchParams;
  if (!UUID.test(runId)) notFound();
  const supabase = await createSupabaseServerClient();
  const [{ data: runRow }, { data: eventRows }] = await Promise.all([
    supabase.from("main_agent_runs").select("id, goal, classroom_id, status, provider, model, cost_usd, input_tokens, output_tokens, started_at, finished_at, error_code").eq("id", runId).eq("teacher_id", profile.id).maybeSingle(),
    supabase.from("main_agent_events").select("seq, type, payload").eq("run_id", runId).order("seq"),
  ]);
  if (!runRow) notFound();
  const run = runRow as RunRow;
  const events = (eventRows ?? []) as Event[];
  const steps = events.filter((event) => event.type === "step").map((event) => event.payload as AgentStep);
  const outcome = events.find((event) => event.type === "result")?.payload as FollowUpOutcome | undefined;
  // A server that stopped mid-run cannot mark the run as failed.
  // eslint-disable-next-line react-hooks/purity -- this server component renders once per request
  const stale = run.status === "running" && Date.now() - Date.parse(run.started_at) > STALE_AFTER_MS;
  const working = run.status === "running" && !stale;
  const last = events.at(-1);
  const current = last?.type === "begin" ? (last.payload as { title: string }).title : "Choosing the next step";

  const practiceId = outcome?.practiceId ?? null;
  const [{ data: classroom }, { data: practice }, { data: activityRows }, { data: approval }, hash] = await Promise.all([
    supabase.from("classrooms").select("name").eq("id", run.classroom_id ?? "").maybeSingle(),
    practiceId ? supabase.from("interventions").select("id, title, rationale, status").eq("id", practiceId).maybeSingle() : { data: null },
    practiceId ? supabase.from("assessments").select("id, kind, questions(id, position, prompt, options, answer_keys(correct_index, explanation))").eq("intervention_id", practiceId) : { data: [] },
    practiceId ? supabase.from("main_agent_approvals").select("status, expires_at").eq("step_id", practiceId).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null },
    practiceId ? practiceHash(supabase, practiceId) : null,
  ]);
  const activities = ((activityRows ?? []) as Activity[]).sort((a) => (a.kind === "practice" ? -1 : 1));
  const canDecide = practice?.status === "draft" && approval?.status === "pending" && hash;
  const seconds = run.finished_at ? Math.max(1, Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000)) : null;
  const live = run.provider === "openai";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {working ? <LiveRefresh /> : null}
      <header>
        <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href="/teacher/agent"><Icon name="arrow-left" size={16} />NABTA Axis</Link>
        <h1 className="text-balance text-3xl font-medium leading-tight text-ink sm:text-4xl">{classroom?.name ?? "Class"}</h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-ink-muted" dir="auto">{run.goal}</p>
      </header>
      {query.error ? <Alert tone="error">{query.error}</Alert> : null}
      {query.notice ? <Alert tone="success">{query.notice}</Alert> : null}

      <section aria-label="What the agent did" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <ol className="space-y-5">
          {steps.map((step, index) => (
            <li className="flex gap-3" key={index}>
              <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full ${step.ok ? "bg-plant-600 text-white" : "bg-gold-50 text-gold-700"}`}><Icon name={step.ok ? "check" : "lock"} size={16} /></span>
              <div className="min-w-0">
                <p className="font-medium text-ink">{step.ok ? step.title : `${step.title}: not allowed`}</p>
                <p className="text-sm leading-6 text-ink-soft" dir="auto">{step.detail}</p>
              </div>
            </li>
          ))}
          {working ? (
            <li className="flex items-center gap-3" role="status">
              <span className="grid size-8 shrink-0 place-items-center text-plant-600"><span aria-hidden="true" className="nabta-button-spinner" /></span>
              <p className="text-ink-soft">{current}…</p>
            </li>
          ) : null}
        </ol>
        {stale || run.status === "failed" ? <Alert className="mt-4" tone="error">{FAILURE[run.error_code ?? "failed"] ?? FAILURE.failed}</Alert> : null}
      </section>

      {outcome ? (
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-xl font-semibold text-ink">{DECISION_TITLE[outcome.decision]}</h2>
          {outcome.decision === "gap_found" ? (
            <>
              <p className="mt-2 max-w-2xl leading-7 text-ink-soft" dir="auto">{outcome.message}</p>
              <p className="mt-3 text-sm text-ink-muted">This class has Axis Core. Preparing practice and comparing the result starts with Axis Expanded, in the Growth plan.</p>
            </>
          ) : null}
          {outcome.comparison ? <Comparison {...outcome.comparison} /> : null}
          {practice && outcome.decision === "practice_ready" ? (
            <>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft" dir="auto">{practice.rationale}</p>
              {activities.map((activity) => (
                <details className="mt-4 border-t border-line pt-2" key={activity.id} open={activity.kind === "practice"}>
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium text-ink">
                    {activity.kind === "practice" ? "Practice" : "Follow-up check"}
                    <span className="text-sm font-normal text-ink-muted">{activity.questions.length} question{activity.questions.length === 1 ? "" : "s"}</span>
                  </summary>
                  <ol className="space-y-5 py-2">
                    {[...activity.questions].sort((a, b) => a.position - b.position).map((question, index) => {
                      const key = Array.isArray(question.answer_keys) ? question.answer_keys[0] : question.answer_keys;
                      return (
                        <li dir="auto" key={question.id}>
                          <p className="text-ink">{index + 1}. {question.prompt}</p>
                          <ul className="mt-1 space-y-1 text-sm text-ink-soft">
                            {question.options.map((option, place) => (
                              <li className={place === key?.correct_index ? "flex items-center gap-2 font-medium text-plant-700" : "ps-6"} key={option}>
                                {place === key?.correct_index ? <Icon name="check" size={16} /> : null}{option}
                                {place === key?.correct_index ? <span className="sr-only">(correct answer)</span> : null}
                              </li>
                            ))}
                          </ul>
                          {key?.explanation ? <p className="mt-1 text-sm text-ink-muted">{key.explanation}</p> : null}
                        </li>
                      );
                    })}
                  </ol>
                </details>
              ))}
              {canDecide ? (
                <form action={decideOnPractice} className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-5">
                  <input name="runId" type="hidden" value={run.id} />
                  <input name="practiceId" type="hidden" value={practice.id} />
                  <input name="seen" type="hidden" value={hash} />
                  <button className={buttonClasses("primary", "lg")} name="decision" type="submit" value="approve">Approve and assign to the class</button>
                  <Link className={buttonClasses("secondary", "lg")} href={`/teacher/interventions/${practice.id}`}>Edit questions</Link>
                  <button className={buttonClasses("ghost", "lg")} name="decision" type="submit" value="decline">Set aside</button>
                </form>
              ) : (
                <p className="mt-4 border-t border-line pt-4 text-sm text-ink-soft">
                  {practice.status === "draft" ? (approval?.status === "rejected" ? "You set this practice aside. " : "Waiting for your review. ") : practice.status === "approved" ? "Approved, not assigned yet. " : "You approved this practice and students have it. "}
                  <Link className="font-medium text-plant-700 underline underline-offset-4" href={`/teacher/interventions/${practice.id}`}>Open the practice</Link>
                </p>
              )}
            </>
          ) : null}
          {outcome.decision === "result_ready" && practice ? (
            <Link className={buttonClasses("secondary", "md", "mt-5")} href={`/teacher/interventions/${practice.id}`}>Save this result and close the practice</Link>
          ) : null}
        </section>
      ) : null}

      {outcome?.plans?.studentsWithPlans && run.classroom_id ? <PlansCard classroomId={run.classroom_id} plans={outcome.plans} /> : null}

      <p className="text-sm leading-6 text-ink-muted">
        {live ? `Live AI (${run.model})` : "Offline mode: fixed rules, no AI model"}
        {seconds ? `. ${seconds} second${seconds === 1 ? "" : "s"}` : ""}
        {live && run.finished_at ? `. Cost: $${Number(run.cost_usd).toFixed(4)}` : ""}. The agent reads class totals without student names. It cannot assign, grade or send anything.
      </p>
    </div>
  );
}

/** The students' own plans at the time of the run, as counted. Practice above is for the whole class; plans are per student. */
function PlansCard({ classroomId, plans }: { classroomId: string; plans: PlanSummary }) {
  const items = [
    ["Students with a plan", plans.studentsWithPlans],
    ["Objectives in progress", plans.objectivesWorking],
    ["Objectives mastered", plans.objectivesMastered],
    ["Waiting for you", plans.studentsNeedingHelp],
  ] as const;
  return (
    <section aria-labelledby="plans-title" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-ink" id="plans-title">Individual plans in this class</h2>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([label, value]) => (
          <div className={`rounded-lg p-4 ${label === "Waiting for you" && value > 0 ? "bg-danger-700/10" : "bg-canvas"}`} key={label}>
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="mt-1 text-2xl font-medium tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm leading-6 text-ink-soft">
        {plans.studentsNeedingHelp > 0
          ? `${plans.studentsNeedingHelp} student${plans.studentsNeedingHelp === 1 ? "" : "s"} missed both mastery checks on an objective and need${plans.studentsNeedingHelp === 1 ? "s" : ""} you. `
          : ""}
        <Link className="font-medium text-plant-700 underline underline-offset-4" href={`/teacher/classrooms/${classroomId}/plans`}>Open the plans</Link>
      </p>
    </section>
  );
}

function Comparison({ objective, students, comparable, beforePercent, afterPercent, beforeAnswers, afterAnswers, notes }: NonNullable<FollowUpOutcome["comparison"]>) {
  return (
    <div className="mt-3">
      <p className="text-ink-soft" dir="auto">{objective}</p>
      <dl className="mt-4 grid max-w-md grid-cols-2 gap-4">
        {([["First check", beforePercent, beforeAnswers], ["Follow-up", afterPercent, afterAnswers]] as const).map(([label, percent, answers]) => (
          <div className="rounded-lg bg-canvas p-4" key={label}>
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="mt-1 text-3xl font-medium tabular-nums text-ink">{percent === null ? "None" : `${percent}%`}</dd>
            <dd className="text-sm text-ink-muted">correct, {answers} answers</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink-soft">
        {comparable ? `Same ${students} students, different questions of the same kind. This shows a change, not what caused it.` : "These two checks are too different, or too small, to compare fairly."}
      </p>
      {!comparable && notes.length ? <ul className="mt-2 list-disc ps-5 text-sm leading-6 text-ink-muted">{notes.slice(0, 4).map((note) => <li key={note}>{note}</li>)}</ul> : null}
    </div>
  );
}