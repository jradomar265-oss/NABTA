import Link from "next/link";
import { notFound } from "next/navigation";

import { approveIntervention, assignIntervention, evaluateIntervention, reviewIntervention, saveInterventionQuestions } from "@/app/actions/interventions";
import { Icon } from "@/components/ui/icon";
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
        {classroom?.name ?? "Class"}
      </Link>
      <header>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-balance text-3xl font-medium leading-tight text-ink sm:text-4xl">{intervention.title}</h1>
            <p className="mt-1 text-base text-ink-muted">{intervention.scope === "student" ? "For one student" : "For the whole class"}, {intervention.status}</p>
          </div>
          <span className={`rounded-full px-4 py-2 text-sm font-medium ${isReviewed ? "bg-lime-100 text-forest-700" : "bg-gold-300 text-charcoal"}`}>
            {isReviewed ? "Reviewed" : "Review required"}
          </span>
        </div>
        {query.error && <p className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700" role="alert">{query.error}</p>}
        {query.notice && <p className="mt-3 rounded-lg bg-leaf-50 px-3 py-2 text-sm font-semibold text-plant-700" role="status">{query.notice}</p>}
      </header>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Proposed plan</h2>
        {plan ? (
          <div className="mt-3 space-y-3 text-sm text-ink-soft">
            <p><span className="font-semibold text-ink">Target objective:</span> {plan.target.objectiveStatement}</p>
            <p><span className="font-semibold text-ink">Scope:</span> {plan.target.scope === "student" ? "one student" : "whole class"}</p>
            <p><span className="font-semibold text-ink">Evidence:</span> {plan.evidence.insufficientEvidence ? "Insufficient evidence — proposal must be treated as a hypothesis." : `${plan.evidence.objectiveAttempts} objective attempts from ${plan.evidence.objectiveStudentsAttempted} students.`}</p>
            {plan.evidence.limitations.length > 0 && (
              <div className="rounded-lg bg-surface-muted p-3 text-xs leading-5">
                <p className="font-semibold">Limitations</p>
                <ul className="mt-1 list-disc pl-4">{plan.evidence.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            )}
            <p><span className="font-semibold text-ink">Activities:</span> {plan.practice.questionCount} practice questions, {plan.followUp.questionCount} follow-up questions.</p>
          </div>
        ) : (
          <p className="mt-2 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">The stored plan is invalid or missing. This intervention cannot be approved.</p>
        )}

        {intervention.status === "draft" && plan && (
          <form action={reviewIntervention} className="mt-4 space-y-3">
            <input name="interventionId" type="hidden" value={intervention.id} />
            <input name="classroomId" type="hidden" value={intervention.classroom_id} />
            <label className="block text-sm text-ink-soft">Title
              <input className="nb-input mt-1 font-normal" defaultValue={intervention.title} maxLength={160} name="title" required />
            </label>
            <label className="block text-sm text-ink-soft">Why this practice
              <textarea className="nb-input mt-1 font-normal" rows={4} defaultValue={intervention.rationale} maxLength={1000} name="rationale" />
            </label>
            <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">{isReviewed ? "Save reviewed changes" : "Save review"}</button>
          </form>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Questions under review</h2>
        <p className="mt-1 max-w-[68ch] text-sm leading-6 text-ink-muted">Students see these only after you approve and assign them, and never the answer keys. If you edit a question, review and approve again.</p>
        <form action={saveInterventionQuestions} className="mt-3 space-y-4">
          <input name="interventionId" type="hidden" value={intervention.id} />
          <input name="classroomId" type="hidden" value={intervention.classroom_id} />
          {assessmentIds.map((assessmentId) => {
            const assessmentQuestions = questions.filter((question) => question.assessment_id === assessmentId);
            const editable = intervention.status === "draft" || intervention.status === "approved";
            return (
              <div className="space-y-3" key={assessmentId}>
                <h3 className="text-base font-semibold text-ink">{assessmentId === intervention.practice_assessment_id ? "Practice" : "Follow-up"}</h3>
                {assessmentQuestions.length === 0 ? <p className="text-xs text-danger-700">No questions available.</p> : assessmentQuestions.map((question, index) => {
                  const key = keys.get(question.id);
                  return (
                    <div className="rounded-lg bg-canvas p-4 text-sm sm:p-5" key={question.id}>
                      <input name="questionId" type="hidden" value={question.id} />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-muted">Question {index + 1}</span>
                        <label className="text-xs font-semibold text-ink-muted">Order
                          <input className="ms-2 min-h-11 w-20 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal" defaultValue={question.position} disabled={!editable} min={0} name={`position_${question.id}`} type="number" />
                        </label>
                      </div>
                      <label className="mt-2 block text-sm text-ink-soft">Prompt
                        <textarea className="nb-input mt-1 font-normal" rows={2} defaultValue={question.prompt} disabled={!editable} maxLength={600} name={`prompt_${question.id}`} />
                      </label>
                      <label className="mt-2 block text-sm text-ink-soft">Options (one per line)
                        <textarea className="nb-input mt-1 font-normal" rows={5} defaultValue={question.options.join("\n")} disabled={!editable} name={`options_${question.id}`} />
                      </label>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <label className="block text-sm text-ink-soft">Correct option (the first is 0)
                          <input className="nb-input mt-1 font-normal" defaultValue={key?.correct_index ?? 0} disabled={!editable} max={5} min={0} name={`correct_${question.id}`} type="number" />
                        </label>
                        <label className="block text-sm text-ink-soft">Explanation
                          <input className="nb-input mt-1 font-normal" defaultValue={key?.explanation ?? ""} disabled={!editable} maxLength={600} name={`explanation_${question.id}`} />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {intervention.status === "draft" || intervention.status === "approved" ? (
            <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">Save questions</button>
          ) : null}
        </form>
      </section>
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Your decision</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {intervention.status === "draft" && isReviewed && (
            <form action={approveIntervention}>
              <input name="interventionId" type="hidden" value={intervention.id} />
              <input name="classroomId" type="hidden" value={intervention.classroom_id} />
              <button className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">Approve reviewed plan</button>
            </form>
          )}
          {intervention.status === "approved" && (
            <form action={assignIntervention}>
              <input name="interventionId" type="hidden" value={intervention.id} />
              <input name="classroomId" type="hidden" value={intervention.classroom_id} />
              <button className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">Assign to students</button>
            </form>
          )}
          {intervention.status === "assigned" && (
            <form action={evaluateIntervention}>
              <input name="interventionId" type="hidden" value={intervention.id} />
              <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">Save the result</button>
            </form>
          )}
          {intervention.status === "draft" && !isReviewed && <p className="text-sm text-ink-muted">Save your review above first. Then you can approve this practice.</p>}
          {intervention.status !== "draft" && !isReviewed && <p className="text-xs text-danger-700">Review is required before approval.</p>}
        </div>
        {evaluation && (
          <div className="mt-4 rounded-lg bg-surface-muted p-3 text-xs leading-5">
            <p className="font-semibold">Saved result</p>
            <p>Baseline attempts: {evaluation.baseline_attempts}; follow-up attempts: {evaluation.followup_attempts}; comparable: {evaluation.comparable ? "yes" : "no"}.</p>
            {evaluation.comparable && <p>Average movement: {evaluation.delta === null ? "not available" : `${Number(evaluation.delta).toFixed(1)} points`}.</p>}
            {evaluationEvidence?.comparability?.headline && <p className="mt-1 font-semibold">{evaluationEvidence.comparability.headline}</p>}
            {evaluationEvidence?.comparability?.mismatches?.length ? (
              <ul className="mt-1 list-disc pl-4">
                {evaluationEvidence.comparability.mismatches.map((mismatch) => <li key={`${mismatch.area}-${mismatch.detail}`}>{mismatch.area}: {mismatch.detail}</li>)}
              </ul>
            ) : null}
            {evaluation.limitations?.length > 0 && <ul className="mt-1 list-disc pl-4">{evaluation.limitations.map((item: string) => <li key={item}>{item}</li>)}</ul>}
            <p className="mt-1 font-semibold text-ink-muted">Descriptive only; no causal claim is made.</p>
          </div>
        )}
      </section>
    </section>
  );
}
