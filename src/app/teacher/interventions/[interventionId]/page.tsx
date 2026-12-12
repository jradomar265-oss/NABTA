import Link from "next/link";
import { notFound } from "next/navigation";

import { approveIntervention, assignIntervention, evaluateIntervention, rebuildPlan, reviewIntervention, saveInterventionQuestions } from "@/app/actions/interventions";
import { Icon } from "@/components/ui/icon";
import { localizeEvidence } from "@/features/teacher-analytics/evidence-text";
import { teacherInterventions } from "@/i18n/messages/teacher-interventions";
import { getI18n } from "@/i18n/server";
import { requireRole } from "@/lib/auth/require-role";
import { parseInterventionPlan } from "@/lib/learning/intervention-plan";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Params = Promise<{ interventionId: string }>;
type SearchParams = Promise<{ error?: string; notice?: string }>;

type Intervention = {
  id: string;
  classroom_id: string;
  lesson_id: string;
  title: string;
  rationale: string;
  status: "draft" | "approved" | "assigned" | "completed" | "evaluated";
  scope: "class" | "student";
  student_id: string | null;
  plan: unknown;
  reviewed_at: string | null;
  reviewed_by: string | null;
  reviewed_revision: string | null;
  practice_assessment_id: string | null;
  follow_up_assessment_id: string | null;
};

type Question = {
  id: string;
  assessment_id: string;
  position: number;
  prompt: string;
  options: string[];
  difficulty: string | null;
};

type AnswerKey = { question_id: string; correct_index: number; explanation: string | null };

export const dynamic = "force-dynamic";

export default async function InterventionReviewPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("teacher");
  const { interventionId } = await params;
  const query = await searchParams;
  const { m, fmt, locale } = await getI18n(teacherInterventions);
  const ev = (text: string) => localizeEvidence(text, locale);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !user) notFound();

  const { data: interventionRow } = await supabase
    .from("interventions")
    .select("id, classroom_id, lesson_id, title, rationale, status, scope, student_id, plan, reviewed_at, reviewed_by, reviewed_revision, practice_assessment_id, follow_up_assessment_id")
    .eq("id", interventionId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!interventionRow) notFound();
  const intervention = interventionRow as Intervention;
  const plan = parseInterventionPlan(intervention.plan);

  const assessmentIds = [intervention.practice_assessment_id, intervention.follow_up_assessment_id].filter(Boolean) as string[];
  const { data: questionRows } = assessmentIds.length > 0
    ? await supabase.from("questions").select("id, assessment_id, position, prompt, options, difficulty").in("assessment_id", assessmentIds).order("position")
    : { data: [] };
  const questions = (questionRows ?? []) as Question[];
  const questionIds = questions.map((question) => question.id);
  const { data: keyRows } = questionIds.length > 0
    ? await supabase.from("answer_keys").select("question_id, correct_index, explanation").in("question_id", questionIds)
    : { data: [] };
  const keys = new Map(((keyRows ?? []) as AnswerKey[]).map((key) => [key.question_id, key]));
  const { data: classroom } = await supabase.from("classrooms").select("name").eq("id", intervention.classroom_id).maybeSingle();
  const { data: evaluation } = await supabase
    .from("intervention_evaluations")
    .select("baseline_attempts, followup_attempts, baseline_average, followup_average, delta, comparable, limitations, evidence")
    .eq("intervention_id", intervention.id)
    .maybeSingle();
  const evaluationEvidence = (evaluation?.evidence ?? null) as {
    comparability?: { headline?: string; mismatches?: { area: string; detail: string }[] };
    comparison?: { statement?: string; causalClaim?: boolean };
    causalClaim?: boolean;
  } | null;

  const isReviewed = Boolean(intervention.reviewed_at && intervention.reviewed_by && intervention.reviewed_revision);

  return (
    <section className="mx-auto max-w-5xl space-y-4">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href={`/teacher/classrooms/${intervention.classroom_id}#interventions`}>
        <Icon name="arrow-left" size={16} />
        <span dir="auto">{classroom?.name ?? m.classFallback}</span>
      </Link>
      <header>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-balance text-3xl font-medium leading-tight text-ink sm:text-4xl" dir="auto">{intervention.title}</h1>
            <p className="mt-1 text-base text-ink-muted">{fmt.fill(m.scopeLine, { scope: intervention.scope === "student" ? m.scopeStudent : m.scopeClass, status: m.status[intervention.status] ?? intervention.status })}</p>
          </div>
          <span className={`rounded-full px-4 py-2 text-sm font-medium ${isReviewed ? "bg-lime-100 text-forest-700" : "bg-gold-300 text-charcoal"}`}>
            {isReviewed ? m.reviewed : m.reviewRequired}
          </span>
        </div>
        {query.error && <p className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700" role="alert">{query.error}</p>}
        {query.notice && <p className="mt-3 rounded-lg bg-leaf-50 px-3 py-2 text-sm font-semibold text-plant-700" role="status">{query.notice}</p>}
      </header>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{m.plan.title}</h2>
        {plan ? (
          <div className="mt-3 space-y-3 text-sm text-ink-soft">
            <p><span className="font-semibold text-ink">{m.plan.target}</span> <span dir="auto">{plan.target.objectiveStatement}</span></p>
            <p><span className="font-semibold text-ink">{m.plan.scope}</span> {plan.target.scope === "student" ? m.plan.scopeStudent : m.plan.scopeClass}</p>
            <p><span className="font-semibold text-ink">{m.plan.evidence}</span> {plan.evidence.insufficientEvidence ? m.plan.insufficient : fmt.fill(m.plan.attempts, { attempts: fmt.number(plan.evidence.objectiveAttempts), students: fmt.number(plan.evidence.objectiveStudentsAttempted) })}</p>
            {plan.evidence.limitations.length > 0 && (
              <div className="rounded-lg bg-surface-muted p-3 text-xs leading-5">
                <p className="font-semibold">{m.plan.limitations}</p>
                <ul className="mt-1 list-disc ps-4">{plan.evidence.limitations.map((item) => <li dir="auto" key={item}>{ev(item)}</li>)}</ul>
              </div>
            )}
            <p><span className="font-semibold text-ink">{m.plan.activities}</span> {fmt.fill(m.plan.activityCounts, { practice: fmt.number(plan.practice.questionCount), followUp: fmt.number(plan.followUp.questionCount) })}</p>
          </div>
        ) : (
          <div className="mt-2 space-y-3">
            <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{intervention.status === "draft" ? m.plan.invalidDraft : m.plan.invalid}</p>
            {intervention.status === "draft" && (
              <form action={rebuildPlan}>
                <input name="interventionId" type="hidden" value={intervention.id} />
                <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">{m.plan.rebuild}</button>
              </form>
            )}
          </div>
        )}

        {intervention.status === "draft" && plan && (
          <form action={reviewIntervention} className="mt-4 space-y-3">
            <input name="interventionId" type="hidden" value={intervention.id} />
            <input name="classroomId" type="hidden" value={intervention.classroom_id} />
            <label className="block text-sm text-ink-soft">{m.plan.titleField}
              <input className="nb-input mt-1 font-normal" defaultValue={intervention.title} maxLength={160} name="title" required />
            </label>
            <label className="block text-sm text-ink-soft">{m.plan.whyField}
              <textarea className="nb-input mt-1 font-normal" rows={4} defaultValue={intervention.rationale} dir="auto" maxLength={1000} name="rationale" />
            </label>
            <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">{isReviewed ? m.plan.saveReviewed : m.plan.saveReview}</button>
          </form>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{m.questions.title}</h2>
        <p className="mt-1 max-w-[68ch] text-sm leading-6 text-ink-muted">{m.questions.intro}</p>
        <form action={saveInterventionQuestions} className="mt-3 space-y-4">
          <input name="interventionId" type="hidden" value={intervention.id} />
          <input name="classroomId" type="hidden" value={intervention.classroom_id} />
          {assessmentIds.map((assessmentId) => {
            const assessmentQuestions = questions.filter((question) => question.assessment_id === assessmentId);
            const editable = intervention.status === "draft" || intervention.status === "approved";
            return (
              <div className="space-y-3" key={assessmentId}>
                <h3 className="text-base font-semibold text-ink">{assessmentId === intervention.practice_assessment_id ? m.questions.practice : m.questions.followUp}</h3>
                {assessmentQuestions.length === 0 ? <p className="text-xs text-danger-700">{m.questions.none}</p> : assessmentQuestions.map((question, index) => {
                  const key = keys.get(question.id);
                  return (
                    <div className="rounded-lg bg-canvas p-4 text-sm sm:p-5" key={question.id}>
                      <input name="questionId" type="hidden" value={question.id} />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-muted">{fmt.fill(m.questions.question, { n: fmt.number(index + 1) })}</span>
                        <label className="text-xs font-semibold text-ink-muted">{m.questions.order}
                          <input className="ms-2 min-h-11 w-20 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal" defaultValue={question.position} disabled={!editable} min={0} name={`position_${question.id}`} type="number" />
                        </label>
                      </div>
                      <label className="mt-2 block text-sm text-ink-soft">{m.questions.prompt}
                        <textarea className="nb-input mt-1 font-normal" rows={2} defaultValue={question.prompt} dir="auto" disabled={!editable} maxLength={600} name={`prompt_${question.id}`} />
                      </label>
                      <label className="mt-2 block text-sm text-ink-soft">{m.questions.options}
                        <textarea className="nb-input mt-1 font-normal" rows={5} defaultValue={question.options.join("\n")} dir="auto" disabled={!editable} name={`options_${question.id}`} />
                      </label>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <label className="block text-sm text-ink-soft">{m.questions.correct}
                          <input className="nb-input mt-1 font-normal" defaultValue={key?.correct_index ?? 0} disabled={!editable} max={5} min={0} name={`correct_${question.id}`} type="number" />
                        </label>
                        <label className="block text-sm text-ink-soft">{m.questions.explanation}
                          <input className="nb-input mt-1 font-normal" defaultValue={key?.explanation ?? ""} dir="auto" disabled={!editable} maxLength={600} name={`explanation_${question.id}`} />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {intervention.status === "draft" || intervention.status === "approved" ? (
            <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">{m.questions.save}</button>
          ) : null}
        </form>
      </section>
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{m.decision.title}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {intervention.status === "draft" && isReviewed && (
            <form action={approveIntervention}>
              <input name="interventionId" type="hidden" value={intervention.id} />
              <input name="classroomId" type="hidden" value={intervention.classroom_id} />
              <button className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">{m.decision.approve}</button>
            </form>
          )}
          {intervention.status === "approved" && (
            <form action={assignIntervention}>
              <input name="interventionId" type="hidden" value={intervention.id} />
              <input name="classroomId" type="hidden" value={intervention.classroom_id} />
              <button className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">{m.decision.assign}</button>
            </form>
          )}
          {intervention.status === "assigned" && (
            <form action={evaluateIntervention}>
              <input name="interventionId" type="hidden" value={intervention.id} />
              <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">{m.decision.evaluate}</button>
            </form>
          )}
          {intervention.status === "draft" && !isReviewed && <p className="text-sm text-ink-muted">{m.decision.reviewFirst}</p>}
          {intervention.status !== "draft" && !isReviewed && <p className="text-xs text-danger-700">{m.decision.reviewRequired}</p>}
        </div>
        {evaluation && (
          <div className="mt-4 rounded-lg bg-surface-muted p-3 text-xs leading-5">
            <p className="font-semibold">{m.decision.savedResult}</p>
            <p>{fmt.fill(m.decision.attempts, { baseline: fmt.number(evaluation.baseline_attempts), followUp: fmt.number(evaluation.followup_attempts), comparable: evaluation.comparable ? m.decision.yes : m.decision.no })}</p>
            {evaluation.comparable && <p>{fmt.fill(m.decision.movement, { value: evaluation.delta === null ? m.decision.notAvailable : fmt.fill(m.decision.points, { n: fmt.number(Number(evaluation.delta), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) })}</p>}
            {evaluationEvidence?.comparability?.headline && <p className="mt-1 font-semibold">{ev(evaluationEvidence.comparability.headline)}</p>}
            {evaluationEvidence?.comparability?.mismatches?.length ? (
              <ul className="mt-1 list-disc ps-4">
                {evaluationEvidence.comparability.mismatches.map((mismatch) => <li key={`${mismatch.area}-${mismatch.detail}`}>{m.area[mismatch.area as keyof typeof m.area] ?? mismatch.area}: {ev(mismatch.detail)}</li>)}
              </ul>
            ) : null}
            {evaluation.limitations?.length > 0 && <ul className="mt-1 list-disc ps-4">{evaluation.limitations.map((item: string) => <li key={item}>{ev(item)}</li>)}</ul>}
            <p className="mt-1 font-semibold text-ink-muted">{m.decision.descriptiveOnly}</p>
          </div>
        )}
      </section>
    </section>
  );
}
