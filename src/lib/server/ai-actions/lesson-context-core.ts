import { CoreActionSignal } from "./signals";
import { randomUUID } from "node:crypto";

import type { requireActionRole } from "@/lib/auth/action-role";
import {
  LESSON_CONTEXT_PROVENANCE_MAX_CLOCK_SKEW_SECONDS,
  LESSON_CONTEXT_PROVENANCE_RPC,
  provenanceSigningConfigured,
  readLessonContextProvenanceSecret,
  signLessonContextPayload,
  type LessonContextSigningFields,
} from "@/lib/server/provenance/sign-lesson-context";
import {
  AiAnalysisError,
  LESSON_CONTEXT_PROMPT_VERSION,
  LESSON_CONTEXT_SCHEMA_VERSION,
  OPENAI_LESSON_CONTEXT_PROMPT_VERSION,
  lessonContextSourceHash,
  parseLessonContext,
  resolveLessonContextGenerator,
  type LessonContextSource,
} from "@/lib/ai";
import { aiErrorMessage } from "@/lib/ai/error-text";
import { contentLanguage, pickLanguage, type Locale } from "@/lib/ai/language";

/**
 * Server actions for the private (teacher-only) AI lesson context.
 *
 * Security invariants:
 *  - identity always comes from the session (`requireActionRole("teacher")`),
 *  - every read/write is constrained to lessons the caller owns,
 *  - the AI layer receives lesson material only (never student data, answer keys
 *    or correct-option indices),
 *  - generation persistence is HMAC-signed and atomic: this action never inserts
 *    into `agent_runs`/`lesson_contexts` directly; a SECURITY DEFINER RPC
 *    verifies the signed provenance before writing the audit row + draft version
 *    together, and if server-side signing is missing the action fails closed
 *    before any provider call,
 *  - new versions are immutable; approval only flips a draft to approved and
 *    supersedes the previous approved version (history is never destroyed),
 *  - provider selection is explicit (`AI_PROVIDER=mock|openai`) with no silent
 *    fallback; failures are audited (signed) and never create an approvable context.
 */


function teacherError(returnTo: string, message: string, detail?: string): never {
  const query = new URLSearchParams({ error: message });
  if (detail) query.set("detail", detail.slice(0, 180));
  redirect(`${returnTo}?${query.toString()}`);
}

function teacherNotice(returnTo: string, notice: string): never {
  redirect(`${returnTo}?notice=${notice}`);
}

/**
 * Provider/model names for audit rows written before a generator exists.
 * Only non-secret configuration names are ever persisted; keys never leave the
 * process (and are never logged or written to the database).
 */
function requestedProviderInfo(env: NodeJS.ProcessEnv = process.env): { provider: string; model: string } {
  const provider = (env.AI_PROVIDER ?? "").trim().toLowerCase();
  if (provider === "openai" || provider === "openai-compatible") return { provider: "openai", model: (env.AI_MODEL ?? env.OPENAI_MODEL ?? "").trim() };
  // An empty AI_PROVIDER means mock, as for every other AI module (resolveProviderSelection).
  if (provider === "mock" || provider === "") return { provider: "mock", model: "mock" };
  // Any unknown or unsupported provider is recorded as an explicit failed-attempt
  // provenance value; the signed RPC accepts this only for status='failed'.
  return { provider: "unconfigured", model: "" };
}

type SupabaseActionClient = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

type SignedLessonContextRequest = {
  supabase: SupabaseActionClient;
  secret: string;
  teacherId: string;
  lessonId: string;
  sourceHash: string;
  expectedVersion: number;
  previousContextId: string;
  provider: string;
  model: string;
  promptVersion: string;
  schemaVersion: string;
  status: "succeeded" | "failed";
  errorMessage?: string;
  contextText?: string;
};

type SignedLessonContextResult = { ok: true; id: string } | { ok: false };

/**
 * Signs the frozen provenance payload and asks the SECURITY DEFINER RPC to write
 * the audit row and (for a success) the context version in one transaction.
 *
 * This is the ONLY persistence path for lesson-context generation: there is no
 * direct `agent_runs`/`lesson_contexts` insert and no unsigned fallback.
 */
async function recordSignedLessonContext(
  request: SignedLessonContextRequest,
): Promise<SignedLessonContextResult> {
  const issuedAtEpoch = Math.floor(Date.now() / 1000);
  const expiresAtEpoch = issuedAtEpoch + LESSON_CONTEXT_PROVENANCE_MAX_CLOCK_SKEW_SECONDS;
  const requestId = randomUUID();
  const agentRunId = randomUUID();
  const errorMessage = (request.errorMessage ?? "").slice(0, 400);
  const contextText = request.status === "succeeded" ? (request.contextText ?? "") : "";

  const fields: LessonContextSigningFields = {
    requestId,
    issuedAtEpoch: String(issuedAtEpoch),
    expiresAtEpoch: String(expiresAtEpoch),
    teacherId: request.teacherId,
    lessonId: request.lessonId,
    agentRunId,
    provider: request.provider,
    model: request.model,
    promptVersion: request.promptVersion,
    schemaVersion: request.schemaVersion,
    sourceHash: request.sourceHash,
    expectedVersion: String(request.expectedVersion),
    previousContextId: request.previousContextId,
    status: request.status,
    errorMessage,
    contextText,
  };
  const signature = signLessonContextPayload(fields, request.secret);

  const { data, error } = await request.supabase.rpc(LESSON_CONTEXT_PROVENANCE_RPC, {
    p_request_id: requestId,
    p_issued_at_epoch: issuedAtEpoch,
    p_expires_at_epoch: expiresAtEpoch,
    p_teacher_id: request.teacherId,
    p_lesson_id: request.lessonId,
    p_agent_run_id: agentRunId,
    p_provider: request.provider,
    p_model: request.model,
    p_prompt_version: request.promptVersion,
    p_schema_version: request.schemaVersion,
    p_source_hash: request.sourceHash,
    p_expected_version: request.expectedVersion,
    p_previous_context_id: request.previousContextId ? request.previousContextId : null,
    p_status: request.status,
    p_error_message: errorMessage,
    p_context_text: contextText,
    p_signature: signature,
  });

  if (error || typeof data !== "string" || data.length === 0) return { ok: false };
  return { ok: true, id: data };
}

/** Best-effort signed audit for a failed attempt; never falls back to unsigned writes. */
async function recordFailedSignedAttempt(
  request: Omit<SignedLessonContextRequest, "status" | "errorMessage" | "contextText"> & { errorMessage: string },
): Promise<void> {
  const result = await recordSignedLessonContext({
    ...request,
    status: "failed",
    errorMessage: request.errorMessage,
    contextText: "",
  });
  if (!result.ok) {
    console.error("[lesson-context] signed failed-generation audit could not be recorded");
  }
}

/**
 * Server-side usage accounting for live generations.
 *
 * `agent_runs` has no token/cost columns and Phase 1 forbids a new migration, so
 * usage is emitted as a structured, secret-free server log. Nothing here is
 * fabricated: token counts come from the provider response, and cost is only
 * present when the operator configured per-million prices.
 */
function logUsage(values: {
  lessonId: string;
  provider: string;
  model: string;
  run: {
    attempts?: number;
    requestId?: string;
    usage?: {
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
      estimatedCostUsd?: number;
    };
  };
}): void {
  const usage = values.run.usage;
  if (!usage) return;
  console.info(
    "[lesson-context] generation usage " +
      JSON.stringify({
        lessonId: values.lessonId,
        provider: values.provider,
        model: values.model,
        attempts: values.run.attempts ?? null,
        requestId: values.run.requestId ?? null,
        inputTokens: usage.inputTokens ?? null,
        outputTokens: usage.outputTokens ?? null,
        totalTokens: usage.totalTokens ?? null,
        estimatedCostUsd: usage.estimatedCostUsd ?? null,
        priced: typeof usage.estimatedCostUsd === "number",
      }),
  );
}

/**
 * Resolves the lesson-level education context.
 *
 * Grade/subject/curriculum currently live on the classroom, not the lesson. We only
 * use them when the lesson is assigned to exactly one classroom; with zero or multiple
 * assignments we deliberately pass nulls so the generator reports the gap in
 * `uncertainties` instead of borrowing unrelated metadata.
 */
async function resolveClassroomContext(
  supabase: Awaited<ReturnType<typeof requireActionRole>>["supabase"],
  lessonId: string,
): Promise<{ grade: number | null; subject: string | null; curriculum: string | null }> {
  const { data } = await supabase
    .from("lesson_assignments")
    .select("classroom_id, classrooms(grade_level, subject, curriculum)")
    .eq("lesson_id", lessonId);

  const rows = (data ?? []) as Array<{
    classroom_id: string;
    classrooms: { grade_level: number | null; subject: string | null; curriculum: string | null } | Array<{ grade_level: number | null; subject: string | null; curriculum: string | null }> | null;
  }>;
  if (rows.length !== 1) return { grade: null, subject: null, curriculum: null };

  const first = rows[0].classrooms;
  const classroom = Array.isArray(first) ? first[0] : first;
  return {
    grade: classroom?.grade_level ?? null,
    subject: classroom?.subject ?? null,
    curriculum: classroom?.curriculum ?? null,
  };
}

/**
 * Generates an immutable new private context version for one owned lesson.
 *
 * Persistence goes exclusively through the HMAC-signed
 * `record_lesson_context_signed` SECURITY DEFINER RPC, which writes the audit
 * row and the immutable context version atomically. There is no direct
 * `agent_runs`/`lesson_contexts` insert and no unsigned fallback. If server-side
 * signing is not configured this fails closed BEFORE any provider call/spend.
 */

type CoreSupabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];
function revalidatePath(_path: string): void { void _path; }
function redirect(url: string): never { throw new CoreActionSignal(url); }

/**
 * Teacher-facing text, in the interface language of the teacher who asked. The signed
 * audit record keeps its English `errorMessage`; only what the teacher sees changes.
 */
const TEXT = {
  en: {
    lessonNotFound: "That lesson could not be found.", // i18n-ignore
    signingMissing: "The lesson context could not be generated because server-side provenance signing is not configured. Nothing was saved.", // i18n-ignore
    providerInvalid: "The AI provider is not configured correctly. Nothing was saved.", // i18n-ignore
    generationFailed: "The lesson context could not be generated. Nothing was saved.", // i18n-ignore
    invalidOutput: "The AI response did not match the required structure. Nothing was saved.", // i18n-ignore
    notSaved: "The lesson context could not be saved. Nothing was saved.", // i18n-ignore
  },
  ar: {
    lessonNotFound: "تعذّر العثور على هذا الدرس.",
    signingMissing: "تعذّر إنشاء سياق الدرس لأن توقيع المصدر على الخادم غير مُعَدّ، ولم يُحفظ شيء.",
    providerInvalid: "مزوّد الذكاء الاصطناعي غير مُعَدّ إعدادًا صحيحًا، ولم يُحفظ شيء.",
    generationFailed: "تعذّر إنشاء سياق الدرس، ولم يُحفظ شيء.",
    invalidOutput: "لم يطابق رد الذكاء الاصطناعي البنية المطلوبة، ولم يُحفظ شيء.",
    notSaved: "تعذّر حفظ سياق الدرس، ولم يُحفظ شيء.",
  },
};

export async function runLessonContextGeneration(args: { supabase: CoreSupabase; user: { id: string }; lessonId: string; returnTo: string; locale?: Locale }): Promise<never> {
  if (typeof window !== "undefined") throw new Error("AI action cores are server-only.");
  const { supabase, user, lessonId, returnTo } = args;
  const locale = args.locale ?? "en";
  const t = pickLanguage(TEXT, locale);

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, title, learning_objective, content")
    .eq("id", lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) teacherError(returnTo, t.lessonNotFound);

  const { data: objectiveRows } = await supabase
    .from("lesson_objectives")
    .select("id, statement, skills, approved")
    .eq("lesson_id", lesson.id)
    .eq("teacher_id", user.id)
    .eq("approved", true)
    .order("position", { ascending: true });

  const objectives = ((objectiveRows ?? []) as Array<{ id: string; statement: string; skills: string[] | null }>).map((row) => ({
    id: row.id,
    statement: row.statement,
    skills: row.skills ?? [],
  }));

  const classroom = await resolveClassroomContext(supabase, lesson.id);

  const { data: materialRows } = await supabase
    .from("lesson_materials")
    .select("original_filename, extracted_text")
    .eq("lesson_id", lesson.id)
    .eq("teacher_id", user.id)
    .eq("extraction_status", "ready")
    .order("updated_at", { ascending: false })
    .limit(3);
  let materialChars = 0;
  const materials = ((materialRows ?? []) as Array<{ original_filename: string; extracted_text: string | null }>)
    .filter((row) => row.extracted_text)
    .map((row) => {
      const remaining = Math.max(0, 6000 - materialChars);
      const text = (row.extracted_text ?? "").slice(0, remaining);
      materialChars += text.length;
      return { filename: row.original_filename, text };
    })
    .filter((row) => row.text.length > 0);

  const source: LessonContextSource = {
    lessonId: lesson.id,
    title: lesson.title,
    grade: classroom.grade,
    subject: classroom.subject,
    curriculum: classroom.curriculum,
    learningObjectiveHint: lesson.learning_objective ?? "",
    lessonContent: lesson.content ?? "",
    materials,
    objectives,
  };

  // Fail closed BEFORE any provider call: without server-side signing there is
  // no trusted way to persist provenance, so no generation (and no spend) may
  // happen at all.
  if (!provenanceSigningConfigured()) {
    teacherError(returnTo, t.signingMissing);
  }
  const provenanceSecret = readLessonContextProvenanceSecret();
  if (provenanceSecret === null) {
    teacherError(returnTo, t.signingMissing);
  }

  // Expected version/previous context are derived from a trusted database read,
  // never from the request; the signed RPC re-validates them before writing.
  const { data: latestContext } = await supabase
    .from("lesson_contexts")
    .select("id, version")
    .eq("lesson_id", lesson.id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const expectedVersion = ((latestContext?.version as number | undefined) ?? 0) + 1;
  const previousContextId = (latestContext?.id as string | undefined) ?? "";
  const sourceHash = lessonContextSourceHash(source);

  // Explicit provider resolution: no implicit fallback. A missing/invalid
  // configuration is a safe, actionable failure, never a silent mock run.
  let resolved: ReturnType<typeof resolveLessonContextGenerator>;
  try {
    resolved = resolveLessonContextGenerator();
  } catch (error) {
    const info = requestedProviderInfo();
    await recordFailedSignedAttempt({
      supabase,
      secret: provenanceSecret,
      teacherId: user.id,
      lessonId: lesson.id,
      sourceHash,
      expectedVersion,
      previousContextId,
      provider: info.provider,
      model: info.model,
      promptVersion:
        info.provider === "openai" ? OPENAI_LESSON_CONTEXT_PROMPT_VERSION : LESSON_CONTEXT_PROMPT_VERSION,
      schemaVersion: LESSON_CONTEXT_SCHEMA_VERSION,
      errorMessage:
        error instanceof AiAnalysisError
          ? `provider configuration: ${error.message}`
          : "provider configuration is invalid",
    });
    teacherError(returnTo, aiErrorMessage(error, locale, t.providerInvalid));
  }

  const { generator, setup } = resolved;
  const configured = requestedProviderInfo();
  let generated: Awaited<ReturnType<typeof generator.generate>>;
  try {
    // The context is lesson material: it is written in the lesson's own language.
    generated = await generator.generate(source, contentLanguage(source.title, source.learningObjectiveHint, source.lessonContent));
  } catch (error) {
    // Which rule the reply broke (field path and rule only, never lesson text).
    console.error("[lesson-context] generation failed", { lessonId: lesson.id, detail: error instanceof AiAnalysisError ? error.detail ?? null : "unexpected" });
    await recordFailedSignedAttempt({
      supabase,
      secret: provenanceSecret,
      teacherId: user.id,
      lessonId: lesson.id,
      sourceHash,
      expectedVersion,
      previousContextId,
      provider: setup.provider,
      model: setup.provider === "openai" ? configured.model : setup.provider,
      promptVersion:
        setup.provider === "openai" ? OPENAI_LESSON_CONTEXT_PROMPT_VERSION : LESSON_CONTEXT_PROMPT_VERSION,
      schemaVersion: LESSON_CONTEXT_SCHEMA_VERSION,
      errorMessage:
        error instanceof AiAnalysisError ? error.message : "The context could not be generated.", // i18n-ignore: signed audit text, never shown
    });
    teacherError(returnTo, aiErrorMessage(error, locale, t.generationFailed));
  }

  // The model output is untrusted input: validate it before anything is stored.
  const parsedContext = parseLessonContext(generated.context);
  if (!parsedContext.ok) {
    await recordFailedSignedAttempt({
      supabase,
      secret: provenanceSecret,
      teacherId: user.id,
      lessonId: lesson.id,
      sourceHash,
      expectedVersion,
      previousContextId,
      provider: generated.run.provider,
      model: generated.run.model,
      promptVersion: generated.run.promptVersion,
      schemaVersion: generated.run.schemaVersion,
      errorMessage: `invalid model output: ${parsedContext.reason}`,
    });
    teacherError(returnTo, t.invalidOutput);
  }

  // Full signed success payload: the SECURITY DEFINER RPC inserts the audit row
  // and the immutable context version together (atomic; no orphan audit row).
  const persisted = await recordSignedLessonContext({
    supabase,
    secret: provenanceSecret,
    teacherId: user.id,
    lessonId: lesson.id,
    sourceHash,
    expectedVersion,
    previousContextId,
    provider: generated.run.provider,
    model: generated.run.model,
    promptVersion: generated.run.promptVersion,
    schemaVersion: generated.run.schemaVersion,
    status: "succeeded",
    errorMessage: "",
    contextText: JSON.stringify(parsedContext.value),
  });
  if (!persisted.ok) {
    teacherError(returnTo, t.notSaved);
  }

  logUsage({ lessonId: lesson.id, provider: generated.run.provider, model: generated.run.model, run: generated.run });

  revalidatePath("/teacher");
  teacherNotice(returnTo, setup.isMock ? "context-generated-mock" : "context-generated");
}

