import type { Model, ModelRequest, ModelResponse } from "@openai/agents";

import type { requireActionRole } from "@/lib/auth/action-role";
import { resolveChallengeGenerator } from "@/lib/ai";
import { completeChat, type ChatConfig, type ChatMessage } from "@/lib/ai/chat";
import type { Locale } from "@/lib/ai/language";
import { createInterventionDraft } from "@/lib/server/ai-actions/interventions-core";
import { isCoreActionSignal } from "@/lib/server/ai-actions/signals";
import { compareIntervention } from "@/lib/server/interventions/evaluate";
import { classifyCoreSignalUrl } from "@/lib/server/orchestration/executor-core";

import { inputHash, planHash } from "../approvals";
import { executeBudgetedProvider, providerUsageCost } from "../budget-lifecycle";
import { createServiceRoleBudgetRuntime } from "../budget-rpc";
import { estimateRequestCost } from "../budget-service";
import { AGENT_MAX_RUN_COST_USD, AGENT_MAX_TOOL_CALLS, AGENT_MAX_TURNS } from "../contracts";
import { BudgetedModel, createOpenAIModel } from "../sdk-runtime";
import { loadClassData } from "./class-data";
import { runFollowUp, ToolRefusal, type AgentLog, type AgentWorld } from "./run";

type Supabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];
/** `locale` is the interface language of the teacher who started the run; what the agent writes follows it. */
type Scope = { supabase: Supabase; teacherId: string; classroomId: string; goal: string; canPractise: boolean; locale?: Locale };

/** Why the practice was proposed, stored with the draft in the teacher's language. Numbers and quoted questions are inserted as they are. */
function draftRationale(objective: Parameters<AgentWorld["draft"]>[0], locale: Locale | undefined): string {
  const mistake = objective.commonMistake;
  if (locale === "ar") {
    return `كانت ${objective.correctPercent}% من ${objective.answers} إجابة عن هذا الهدف صحيحة، من ${objective.students} طالب (${objective.source}).${mistake ? ` أكثر الأخطاء شيوعًا: اختيار «${mistake.chosen}» في «${mistake.question}»` : ""}`;
  }
  return `${objective.correctPercent}% of ${objective.answers} answers on this objective were correct, from ${objective.students} students (${objective.source}).${mistake ? ` Most common mistake: choosing "${mistake.chosen}" for "${mistake.question}"` : ""}`;
}

export const ASSIGN_TOOL = "practice.assign";
export const STALE_AFTER_MS = 4 * 60_000;
const RUN_TIMEOUT_MS = 170_000;
const QUESTION_TOKENS = 2_500;

export const isLiveAgent = () => process.env.AI_PROVIDER === "openai";

export async function createFollowUpRun({ supabase, teacherId, classroomId, goal }: Scope): Promise<string> {
  const live = isLiveAgent();
  const { data, error } = await supabase.from("main_agent_runs").insert({
    teacher_id: teacherId,
    goal,
    classroom_id: classroomId,
    provider: live ? "openai" : "rules",
    model: live ? modelName() : "fixed-rules",
    max_turns: AGENT_MAX_TURNS,
    max_tool_calls: AGENT_MAX_TOOL_CALLS,
    max_cost_usd: AGENT_MAX_RUN_COST_USD,
  }).select("id").single();
  if (error || !data) throw new Error("The run could not be saved.");
  return data.id as string;
}

const modelName = () => process.env.AI_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini";

/** Writing and checking questions needs more care than choosing a step. On OpenAI a stronger model does it. */
const questionModel = (fallback: string) => process.env.AI_QUESTION_MODEL || (fallback === "gpt-4o-mini" ? "gpt-4.1-mini" : fallback);

/** The exact practice and follow-up questions a teacher is looking at, as one hash. */
export async function practiceHash(supabase: Supabase, interventionId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("questions")
    .select("id, position, kind, prompt, options, assessments!inner(kind, intervention_id), answer_keys(correct_index, explanation)")
    .eq("assessments.intervention_id", interventionId)
    .order("id");
  if (error || !data?.length) return null;
  return inputHash(ASSIGN_TOOL, data);
}

/** Runs after the response is sent. Every ending, good or bad, is written to the run. */
export async function executeFollowUpRun({ supabase, teacherId, classroomId, goal, canPractise, locale, runId }: Scope & { runId: string }): Promise<void> {
  let seq = 0;
  let costUsd = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let providerError: unknown = null;

  async function event(type: string, payload: object) {
    const { error } = await supabase.from("main_agent_events").insert({ run_id: runId, seq: ++seq, type, payload });
    if (error) throw new Error("trace_not_saved");
  }
  const finishRun = (patch: object) => supabase.from("main_agent_runs").update({
    ...patch, cost_usd: Math.round(costUsd * 1e6) / 1e6, input_tokens: inputTokens, output_tokens: outputTokens, updated_at: new Date().toISOString(),
  }).eq("id", runId);

  const log: AgentLog = {
    begin: (title) => event("begin", { title }),
    async step({ input, output, ...shown }) {
      await event("step", shown);
      const { error } = await supabase.from("main_agent_tool_calls").insert({
        run_id: runId, tool_id: shown.tool, tool_version: "1", input, output: output ?? { refused: shown.detail },
        status: shown.ok ? "succeeded" : "denied", error_code: shown.ok ? null : "refused", idempotency_key: `${runId}:${seq}`,
      });
      if (error) throw new Error("trace_not_saved");
    },
  };

  try {
    const live = isLiveAgent();
    const budget = live ? createServiceRoleBudgetRuntime().budget : null;
    const spent = (model: string, usage: { inputTokens: number; outputTokens: number }) => {
      costUsd += providerUsageCost(usage, model);
      inputTokens += usage.inputTokens;
      outputTokens += usage.outputTokens;
    };
    const keepError = async <T,>(request: () => Promise<T>): Promise<T> => {
      try {
        return await request();
      } catch (error) {
        providerError = error;
        throw error;
      }
    };

    // Writing the questions is a paid request too, so it goes through the same budget as the agent's own turns.
    let requests = 0;
    const complete = (config: ChatConfig, messages: ChatMessage[], model = questionModel(config.model)) => executeBudgetedProvider({
      budget: budget!,
      reservation: {
        attemptKey: `${runId}:questions:${++requests}`,
        runId,
        teacherId,
        model,
        amountUsd: estimateRequestCost({ model, inputChars: JSON.stringify(messages).length, maxOutputTokens: QUESTION_TOKENS }),
      },
      provider: () => keepError(async () => {
        const { content, usage } = await completeChat({ ...config, model }, messages, { timeoutMs: 45_000, maxTokens: QUESTION_TOKENS });
        if (usage) spent(model, usage);
        return { value: content, usage };
      }),
    });

    const world: AgentWorld = {
      read: () => loadClassData(supabase, teacherId, classroomId),
      async draft(objective, focus) {
        let practiceId: string;
        try {
          practiceId = await createInterventionDraft({
            supabase,
            user: { id: teacherId },
            classroomId,
            lessonId: objective.lessonId,
            objectiveId: objective.objectiveId,
            generator: budget ? resolveChallengeGenerator(process.env, complete).generator : undefined,
            locale,
            evidence: {
              studentsWithAnswers: objective.students,
              attempts: objective.answers,
              studentsAttempted: objective.students,
              focus: focus || undefined,
              rationale: draftRationale(objective, locale).slice(0, 1000),
            },
          });
        } catch (error) {
          if (isCoreActionSignal(error)) throw new ToolRefusal(classifyCoreSignalUrl(error.url).message);
          throw error;
        }
        const [{ data: saved }, hash] = await Promise.all([
          supabase.from("interventions").select("plan").eq("id", practiceId).single(),
          practiceHash(supabase, practiceId),
        ]);
        const { error } = await supabase.from("main_agent_approvals").insert({
          run_id: runId, plan_revision: 1, step_id: practiceId, tool_id: ASSIGN_TOOL, plan_hash: planHash(saved?.plan), input_hash: hash ?? "",
          expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        });
        if (error) throw new Error("approval_not_saved");
        return practiceId;
      },
      async compare(practice) {
        const result = await compareIntervention({ supabase, user: { id: teacherId }, interventionId: practice.practiceId });
        return {
          practiceId: practice.practiceId,
          objective: practice.objective,
          comparable: result.comparable,
          beforePercent: result.baselineAverage === null ? null : Math.round(result.baselineAverage),
          afterPercent: result.followupAverage === null ? null : Math.round(result.followupAverage),
          beforeAnswers: result.baselineAttempts,
          afterAnswers: result.followupAttempts,
          students: result.comparedStudents,
          changePoints: result.delta,
          notes: result.limitations,
        };
      },
    };

    let model: Model | undefined;
    if (budget) {
      const provider = await createOpenAIModel(modelName());
      const watched: Model = {
        getResponse: (request: ModelRequest): Promise<ModelResponse> => keepError(async () => {
          const response = await provider.getResponse(request);
          if (response.usage.inputTokens || response.usage.outputTokens) spent(modelName(), response.usage);
          return response;
        }),
        getStreamedResponse: (request) => provider.getStreamedResponse(request),
      };
      model = new BudgetedModel(watched, budget, runId, teacherId, modelName(), () => {});
    }

    const outcome = await runFollowUp({ goal, canPractise, locale, world, log, model, signal: AbortSignal.timeout(RUN_TIMEOUT_MS) });
    await event("result", outcome);
    // Only a practice this run drafted has an approval waiting on it. Pointing at an older
    // practice (made by hand, or by an earlier run that is itself waiting) leaves nothing
    // for this run to wait for, and the run would otherwise stay open for good.
    const waiting = outcome.decision === "practice_ready" && outcome.drafted === true;
    await finishRun({ status: waiting ? "awaiting_approval" : outcome.decision === "cannot_continue" ? "blocked" : "completed", finished_at: new Date().toISOString() });
  } catch (error) {
    console.error("[follow-up agent] run failed", { runId, error, providerError });
    await finishRun({ status: "failed", error_code: failureCode(error, providerError), finished_at: new Date().toISOString() });
  }
}

/** A short code for the run page. The provider's own text stays in the server log. */
function failureCode(error: unknown, providerError: unknown): string {
  const text = [providerError, error].map((item) => (item instanceof Error ? `${item.message} ${"detail" in item ? item.detail : ""}` : "")).join(" ");
  if (/quota|credit|billing/i.test(text)) return "no_credit";
  if (/budget/i.test(text)) return "budget_reached";
  if (/timeout|aborted|too long/i.test(text)) return "timeout";
  if (/max turns|did_not_decide/i.test(text)) return "no_decision";
  return "failed";
}