"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { createFollowUpRun, executeFollowUpRun, practiceHash, STALE_AFTER_MS } from "@/lib/agent/follow-up/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { parseInterventionPlan, planRevision } from "@/lib/learning/intervention-plan";
import { canPractise, classAxisLevel, NO_AXIS } from "@/lib/schools/axis";

const PAGE = "/teacher/agent";
const DEFAULT_GOAL = "Find what this class needs most help with";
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
  if (!parsed.success) stop(PAGE, "Choose a class first.");
  const { classroomId } = parsed.data;

  const { supabase, user } = await requireActionRole("teacher");
  const { data: classroom } = await supabase.from("classrooms").select("id").eq("id", classroomId).eq("teacher_id", user.id).maybeSingle();
  if (!classroom) stop(PAGE, "You can start the agent only for a class you lead.");
  const level = await classAxisLevel(supabase, classroomId);
  if (level === "none") stop(PAGE, NO_AXIS);
  const goal = parsed.data.goal.length >= 3 ? parsed.data.goal : `${DEFAULT_GOAL}${canPractise(level) ? ", and prepare practice for it" : ""}.`;

  const { data: active } = await supabase.from("main_agent_runs").select("id").eq("teacher_id", user.id).eq("classroom_id", classroomId)
    .eq("status", "running").gt("started_at", new Date(Date.now() - STALE_AFTER_MS).toISOString()).limit(1).maybeSingle();
  if (active) redirect(`${PAGE}/${active.id}`);
  const { count } = await supabase.from("main_agent_runs").select("id", { count: "exact", head: true }).eq("teacher_id", user.id)
    .gt("started_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= RUNS_PER_DAY) stop(PAGE, `The agent can run ${RUNS_PER_DAY} times a day. Try again tomorrow.`);

  const scope = { supabase, teacherId: user.id, classroomId, goal, canPractise: canPractise(level) };
  let runId: string;
  try {
    runId = await createFollowUpRun(scope);
  } catch {
    stop(PAGE, "The agent could not start. Try again.");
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
  if (!parsed.success) stop(PAGE, "That practice could not be found.");
  const { runId, practiceId, seen } = parsed.data;
  const page = `${PAGE}/${runId}`;
  const approve = formData.get("decision") === "approve";

  const { supabase, user } = await requireActionRole("teacher");
  const { data: practice } = await supabase.from("interventions").select("id, classroom_id, status, plan").eq("id", practiceId).eq("teacher_id", user.id).maybeSingle();
  const plan = parseInterventionPlan(practice?.plan);
  if (!practice || !plan) stop(page, "That practice could not be found.");
  if (practice.status !== "draft") stop(page, "This practice was already decided.");
  if (approve && await practiceHash(supabase, practiceId) !== seen) stop(page, "The questions changed after you opened this page. Read them again, then decide.");

  const now = new Date().toISOString();
  const { data: taken } = await supabase.from("main_agent_approvals")
    .update(approve ? { status: "approved", approved_by: user.id, input_hash: seen } : { status: "rejected", approved_by: user.id, consumed_at: now })
    .eq("step_id", practiceId).eq("status", "pending").gt("expires_at", now).select("id, run_id");
  if (!taken?.length) stop(page, "This practice was already decided, or the approval expired.");
  const approvalId = taken[0].id as string;
  // The run that prepared the practice may be an earlier one than the page it was approved from.
  const closeRuns = () => supabase.from("main_agent_runs").update({ status: "completed", updated_at: now }).in("id", [runId, taken[0].run_id]).eq("status", "awaiting_approval");

  if (!approve) {
    await closeRuns();
    revalidatePath(PAGE, "layout");
    redirect(`${page}?notice=${encodeURIComponent("Set aside. Students will not see this practice.")}`);
  }

  const review = await supabase.from("interventions")
    .update({ reviewed_at: now, reviewed_by: user.id, reviewed_revision: planRevision(plan) }).eq("id", practiceId).eq("status", "draft");
  const approval = review.error ? review : await supabase.from("interventions").update({ status: "approved", approved_at: now }).eq("id", practiceId).eq("status", "draft");
  const assigned = approval.error ? approval : await supabase.rpc("assign_intervention", { p_intervention: practiceId });
  if (assigned.error) {
    await supabase.from("interventions").update({ status: "draft", approved_at: null }).eq("id", practiceId).eq("status", "approved");
    await supabase.from("main_agent_approvals").update({ status: "pending", approved_by: null }).eq("id", approvalId);
    stop(page, "The practice could not be assigned. Students cannot see it. Try again.");
  }
  await supabase.from("main_agent_approvals").update({ status: "consumed", consumed_at: now }).eq("id", approvalId);
  await closeRuns();
  revalidatePath(PAGE, "layout");
  revalidatePath(`/teacher/classrooms/${practice.classroom_id}`);
  revalidatePath("/student");
  redirect(`${page}?notice=${encodeURIComponent("Assigned. Students can start the practice now. The follow-up opens for each student after it.")}`);
}