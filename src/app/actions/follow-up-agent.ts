"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { pick } from "@/i18n/define";
import { getI18n } from "@/i18n/server";
import { aiActions } from "@/i18n/messages/ai-actions";
import { contentLanguage } from "@/lib/ai/language";
import { createFollowUpRun, executeFollowUpRun, practiceHash, STALE_AFTER_MS } from "@/lib/agent/follow-up/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { planRevision } from "@/lib/learning/intervention-plan";
import { evaluateInterventionComparable } from "@/lib/server/interventions/evaluate";
import { readInterventionPlan } from "@/lib/server/interventions/stored-plan";
import { canPractise, classAxisLevel, noAxisMessage } from "@/lib/schools/axis";

const PAGE = "/teacher/agent";
const RUNS_PER_DAY = 20;

function stop(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** Starts a run and opens its page. The work goes on after the response, so the steps can be followed. */
export async function startFollowUpAgent(formData: FormData) {
  const parsed = z.object({ classroomId: z.string().uuid(), goal: z.string().trim().max(500) }).safeParse({
    classroomId: formData.get("classroomId"),
    goal: formData.get("goal") ?? "",
  });
  const { m, fmt, locale } = await getI18n(aiActions);
  if (!parsed.success) stop(PAGE, m.chooseClass);
  const { classroomId } = parsed.data;

  const { supabase, user } = await requireActionRole("teacher");
  const { data: classroom } = await supabase.from("classrooms").select("id").eq("id", classroomId).eq("teacher_id", user.id).maybeSingle();
  if (!classroom) stop(PAGE, m.agent.notYourClass);
  const level = await classAxisLevel(supabase, classroomId);
  if (level === "none") stop(PAGE, noAxisMessage(locale));
  // The agent's steps, practice and report are about this class's lessons: they use the lessons'
  // own language. Refusals before the run starts (above) follow the interface language.
  const { data: lessonRows } = await supabase
    .from("lesson_assignments")
    .select("lessons(title, learning_objective)")
    .eq("classroom_id", classroomId)
    .limit(20);
  const lessonTexts = ((lessonRows ?? []) as { lessons: { title: string | null; learning_objective: string | null } | { title: string | null; learning_objective: string | null }[] | null }[])
    .flatMap((row) => (Array.isArray(row.lessons) ? row.lessons : row.lessons ? [row.lessons] : []))
    .flatMap((lesson) => [lesson.title, lesson.learning_objective]);
  const contentLocale = lessonTexts.some(Boolean) ? contentLanguage(...lessonTexts) : locale;
  const c = pick(aiActions, contentLocale);
  const goal = parsed.data.goal.length >= 3 ? parsed.data.goal : canPractise(level) ? c.agent.defaultGoalWithPractice : c.agent.defaultGoal;

  const { data: active } = await supabase.from("main_agent_runs").select("id").eq("teacher_id", user.id).eq("classroom_id", classroomId)
    .eq("status", "running").gt("started_at", new Date(Date.now() - STALE_AFTER_MS).toISOString()).limit(1).maybeSingle();
  if (active) redirect(`${PAGE}/${active.id}`);
  const { count } = await supabase.from("main_agent_runs").select("id", { count: "exact", head: true }).eq("teacher_id", user.id)
    .gt("started_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= RUNS_PER_DAY) stop(PAGE, fmt.plural(m.agent.dailyLimit, RUNS_PER_DAY));

  const scope = { supabase, teacherId: user.id, classroomId, goal, canPractise: canPractise(level), locale: contentLocale };
  let runId: string;
  try {
    runId = await createFollowUpRun(scope);
  } catch {
    stop(PAGE, m.agent.notStarted);
  }
  after(() => executeFollowUpRun({ ...scope, runId }));
  redirect(`${PAGE}/${runId}`);
}

const decisionInput = z.object({ runId: z.string().uuid(), practiceId: z.string().uuid(), seen: z.string().max(100) });

/**
 * The teacher's one decision on prepared practice. Approving publishes exactly the questions
 * that were on the page: if they changed since, nothing is assigned. The approval is taken
 * once, so a second click or a second tab does nothing.
 */
export async function decideOnPractice(formData: FormData) {
  const parsed = decisionInput.safeParse({ runId: formData.get("runId"), practiceId: formData.get("practiceId"), seen: formData.get("seen") });
  const { m } = await getI18n(aiActions);
  if (!parsed.success) stop(PAGE, m.agent.practiceNotFound);
  const { runId, practiceId, seen } = parsed.data;
  const page = `${PAGE}/${runId}`;
  const approve = formData.get("decision") === "approve";

  const { supabase, user } = await requireActionRole("teacher");
  const { data: practice } = await supabase.from("interventions")
    .select("id, classroom_id, lesson_id, objective_id, title, rationale, status, scope, student_id, plan, practice_assessment_id, follow_up_assessment_id")
    .eq("id", practiceId).eq("teacher_id", user.id).maybeSingle();
  // A practice saved without its plan: the rebuilt one is stored with the review below.
  const { plan, rebuilt } = practice ? await readInterventionPlan(supabase, practice) : { plan: null, rebuilt: false };
  if (!practice || !plan) stop(page, m.agent.practiceNotFound);
  if (practice.status !== "draft") stop(page, m.agent.alreadyDecided);
  if (approve && await practiceHash(supabase, practiceId) !== seen) stop(page, m.agent.questionsChanged);

  const now = new Date().toISOString();
  const { data: taken } = await supabase.from("main_agent_approvals")
    .update(approve ? { status: "approved", approved_by: user.id, input_hash: seen } : { status: "rejected", approved_by: user.id, consumed_at: now })
    .eq("step_id", practiceId).eq("status", "pending").gt("expires_at", now).select("id, run_id");
  if (!taken?.length) stop(page, m.agent.decidedOrExpired);
  const approvalId = taken[0].id as string;
  // The run that prepared the practice may be an earlier one than the page it was approved from.
  const closeRuns = () => supabase.from("main_agent_runs").update({ status: "completed", updated_at: now }).in("id", [runId, taken[0].run_id]).eq("status", "awaiting_approval");

  if (!approve) {
    await closeRuns();
    revalidatePath(PAGE, "layout");
    redirect(`${page}?notice=${encodeURIComponent(m.agent.setAside)}`);
  }

  const review = await supabase.from("interventions")
    .update({ reviewed_at: now, reviewed_by: user.id, reviewed_revision: planRevision(plan), ...(rebuilt ? { plan } : {}) }).eq("id", practiceId).eq("status", "draft").select("id");
  if (!review.error && !review.data?.length) {
    // Decided on the practice page meanwhile: give the approval back and say so.
    await supabase.from("main_agent_approvals").update({ status: "pending", approved_by: null }).eq("id", approvalId);
    stop(page, m.agent.alreadyDecided);
  }
  const approval = review.error ? review : await supabase.from("interventions").update({ status: "approved", approved_at: now }).eq("id", practiceId).eq("status", "draft");
  const assigned = approval.error ? approval : await supabase.rpc("assign_intervention", { p_intervention: practiceId });
  if (assigned.error) {
    await supabase.from("interventions").update({ status: "draft", approved_at: null, reviewed_at: null, reviewed_by: null, reviewed_revision: null }).eq("id", practiceId).in("status", ["draft", "approved"]);
    await supabase.from("main_agent_approvals").update({ status: "pending", approved_by: null }).eq("id", approvalId);
    stop(page, m.agent.notAssigned);
  }
  await supabase.from("main_agent_approvals").update({ status: "consumed", consumed_at: now }).eq("id", approvalId);
  await closeRuns();
  revalidatePath(PAGE, "layout");
  revalidatePath(`/teacher/classrooms/${practice.classroom_id}`);
  revalidatePath("/student");
  redirect(`${page}?notice=${encodeURIComponent(m.agent.assigned)}`);
}

const saveInput = z.object({ runId: z.string().uuid(), practiceId: z.string().uuid() });

/**
 * Saves the before/after result of practice the agent compared, from the run page, so the
 * teacher does not have to open the practice to keep it. It is the teacher's click, not the
 * agent's: the comparison is computed again from the stored answers at this moment (the same
 * code the practice page uses) and saved with causalClaim false, which the database enforces.
 */
export async function saveAgentResult(formData: FormData) {
  const parsed = saveInput.safeParse({ runId: formData.get("runId"), practiceId: formData.get("practiceId") });
  const { m } = await getI18n(aiActions);
  if (!parsed.success) stop(PAGE, m.agent.practiceNotFound);
  const { runId, practiceId } = parsed.data;
  const page = `${PAGE}/${runId}`;

  const { supabase, user } = await requireActionRole("teacher");
  const { data: run } = await supabase.from("main_agent_runs").select("id").eq("id", runId).eq("teacher_id", user.id).maybeSingle();
  if (!run) stop(PAGE, m.agent.practiceNotFound);
  try {
    await evaluateInterventionComparable({ supabase, user, interventionId: practiceId });
  } catch {
    stop(page, m.agent.resultNotSaved);
  }
  revalidatePath(page);
  revalidatePath(`/teacher/interventions/${practiceId}`);
  redirect(`${page}?notice=${encodeURIComponent(m.agent.resultSaved)}`);
}