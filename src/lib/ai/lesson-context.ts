import { z } from "zod";

import type { Locale } from "./language";

/**
 * Frozen Phase 1 contract for the private, teacher-reviewed lesson context.
 *
 * The Lead writes the server actions against this module; the mock generator in
 * `lesson-context-mock.ts` is the only adapter enabled in Phase 1. Everything a
 * model would return is validated by `lessonContextSchema` before storage, so a
 * mock and a future live adapter can never produce different shapes.
 */

export const LESSON_CONTEXT_PROMPT_VERSION = "lesson-context.v1";
export const LESSON_CONTEXT_SCHEMA_VERSION = "1";
/** Prompt version used only by the OpenAI adapter (live generation). */
export const OPENAI_LESSON_CONTEXT_PROMPT_VERSION = "lesson-context.openai.v2";

/** Everything the context generator is allowed to read. No student data. */
export type LessonContextSource = {
  lessonId: string;
  title: string;
  grade: number | null;
  subject: string | null;
  curriculum: string | null;
  learningObjectiveHint: string;
  lessonContent: string;
  materials?: Array<{ filename: string; text: string }>;
  objectives: Array<{ id: string; statement: string; skills: string[] }>;
};

export type LessonContextFactSource = "lesson" | "objective" | "context";

/** The validated, storable Phase 1 lesson context. */
export type LessonContextV1 = {
  overview: string;
  concepts: string[];
  facts: Array<{ term: string; definition: string; source: LessonContextFactSource }>;
  skills: string[];
  objectives: string[];
  expectedLevel: string;
  misconceptions: string[];
  assessableConcepts: string[];
  outcomeMappings: Array<{ objective: string; concept: string }>;
  uncertainties: string[];
};

/**
 * Optional token/cost accounting for a live run. Only fields the provider
 * actually returned are present; `estimatedCostUsd` is computed solely from a
 * configured price pair and is never fabricated.
 */
export type LessonContextUsage = {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
};

export type LessonContextRun = {
  provider: string;
  model: string;
  inputChars: number;
  durationMs: number;
  promptVersion: string;
  schemaVersion: string;
  /** Total HTTP requests made (transport retries + repair retry). */
  attempts?: number;
  /** Provider response id, when the provider returned one. */
  requestId?: string;
  /** Token usage/cost, when the provider returned usage and pricing is configured. */
  usage?: LessonContextUsage;
};

export type LessonContextGeneration = {
  context: LessonContextV1;
  run: LessonContextRun;
};

/**
 * The provider-independent capability the server actions call. `locale` is the
 * interface language of the teacher who asked (default English); it is kept apart from
 * the source so it never changes the source hash or the allow-listed input.
 */
export interface LessonContextGenerator {
  generate(input: LessonContextSource, locale?: Locale): Promise<LessonContextGeneration>;
}

const sourceObjectiveSchema = z.object({
  id: z.string().trim().min(1).max(200),
  statement: z.string().trim().min(1).max(600),
  skills: z.array(z.string().trim().min(1).max(120)).max(20),
});

/**
 * Input contract. Unknown keys are stripped by zod, so a caller cannot smuggle
 * student identifiers into the generator (or into the deterministic hash).
 * Bounds are deliberately permissive at the edges because they describe stored
 * lesson/classroom data; strict output bounds live on `lessonContextSchema`.
 */
export const lessonContextSourceSchema: z.ZodType<LessonContextSource> = z.object({
  lessonId: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300),
  grade: z.number().int().min(-2).max(30).nullable(),
  subject: z.string().trim().max(120).nullable(),
  curriculum: z.string().trim().max(160).nullable(),
  learningObjectiveHint: z.string().trim().max(600),
  lessonContent: z.string().max(20000),
  materials: z.array(z.object({
    filename: z.string().trim().min(1).max(160),
    text: z.string().max(6000),
  })).max(3).optional(),
  objectives: z.array(sourceObjectiveSchema).max(40),
});

const factSchema = z.object({
  term: z.string().trim().min(2).max(80),
  definition: z.string().trim().min(5).max(400),
  source: z.enum(["lesson", "objective", "context"]),
});

const outcomeMappingSchema = z.object({
  objective: z.string().trim().min(5).max(300),
  concept: z.string().trim().min(2).max(120),
});

/** Output contract. Bounds are frozen by task-27. */
export const lessonContextSchema: z.ZodType<LessonContextV1> = z.object({
  overview: z.string().trim().min(20).max(1200),
  concepts: z.array(z.string().trim().min(2).max(120)).min(1).max(12),
  facts: z.array(factSchema).max(12),
  skills: z.array(z.string().trim().min(2).max(80)).min(1).max(10),
  objectives: z.array(z.string().trim().min(5).max(300)).max(8),
  expectedLevel: z.string().trim().min(3).max(200),
  misconceptions: z.array(z.string().trim().min(5).max(300)).max(10),
  assessableConcepts: z.array(z.string().trim().min(2).max(120)).max(15),
  outcomeMappings: z.array(outcomeMappingSchema).max(20),
  uncertainties: z.array(z.string().trim().min(5).max(300)).max(8),
});

/** Item bounds of every list in the contract, kept beside it so the prompt and the fitter cannot drift. */
export const LESSON_CONTEXT_LIST_BOUNDS = {
  concepts: { max: 12, min: 2, maxLength: 120 },
  facts: { max: 12 },
  skills: { max: 10, min: 2, maxLength: 80 },
  objectives: { max: 8, min: 5, maxLength: 300 },
  misconceptions: { max: 10, min: 5, maxLength: 300 },
  assessableConcepts: { max: 15, min: 2, maxLength: 120 },
  outcomeMappings: { max: 20 },
  uncertainties: { max: 8, min: 5, maxLength: 300 },
} as const;

/**
 * Brings a model's lists within the contract before it is validated: items that are too short
 * or too long are dropped and each list is cut to its maximum count. Nothing is added or
 * rewritten, and the single fields (overview, expectedLevel) are left to the strict check.
 * Strict structured output cannot carry these bounds, so a model often writes one item too many.
 */
export function fitLessonContextLists(raw: unknown): unknown {
  let candidate: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    try { candidate = JSON.parse(text); } catch { return raw; }
  }
  if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) return raw;
  const record = candidate as Record<string, unknown>;
  const inner = record.context;
  const shape = { ...(inner !== null && typeof inner === "object" && !Array.isArray(inner) ? inner as Record<string, unknown> : record) };
  const fits = (value: unknown, min: number, max: number) => typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
  for (const [key, bound] of Object.entries(LESSON_CONTEXT_LIST_BOUNDS)) {
    const list = shape[key];
    if (!Array.isArray(list)) continue;
    let kept = list;
    if ("maxLength" in bound) kept = list.filter((item) => fits(item, bound.min, bound.maxLength));
    if (key === "facts") kept = list.filter((item) => item && typeof item === "object" && fits((item as Record<string, unknown>).term, 2, 80) && fits((item as Record<string, unknown>).definition, 5, 400));
    if (key === "outcomeMappings") kept = list.filter((item) => item && typeof item === "object" && fits((item as Record<string, unknown>).objective, 5, 300) && fits((item as Record<string, unknown>).concept, 2, 120));
    shape[key] = kept.slice(0, bound.max);
  }
  return shape;
}

export type LessonContextParseResult =
  | { ok: true; value: LessonContextV1; repairedNeeded: false }
  | { ok: false; reason: string };

/**
 * The only path by which model/mock output enters the application.
 *
 * Accepts an object or the raw JSON text an adapter returned, strips a fenced
 * code block, and tolerates the common `{"context": {...}}` wrapper. Anything
 * else — junk prose, a partial object, out-of-bounds values — is rejected.
 */
export function parseLessonContext(raw: unknown): LessonContextParseResult {
  let candidate: unknown = raw;

  if (typeof raw === "string") {
    const text = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    if (text.length === 0) {
      return { ok: false, reason: "the response was empty" };
    }
    try {
      candidate = JSON.parse(text);
    } catch {
      return { ok: false, reason: "the response was not valid JSON" };
    }
  }

  if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ok: false, reason: "the response was not a JSON object" };
  }

  // Tolerate {"context": {...}} without accepting junk.
  const record = candidate as Record<string, unknown>;
  const wrapper = record.context;
  const shape = wrapper !== null && typeof wrapper === "object" && !Array.isArray(wrapper)
    ? wrapper
    : record;

  const parsed = lessonContextSchema.safeParse(shape);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.join(".") || "response";
    return { ok: false, reason: `${where}: ${first?.message ?? "did not match the required schema"}` };
  }

  return { ok: true, value: parsed.data, repairedNeeded: false };
}

/** Only the fields the generator is allowed to see, in a fixed order. */
function canonicalSource(input: LessonContextSource): string {
  const source = (input ?? {}) as Partial<LessonContextSource>;
  const objectives = Array.isArray(source.objectives) ? source.objectives : [];

  return JSON.stringify({
    lessonId: typeof source.lessonId === "string" ? source.lessonId : "",
    title: typeof source.title === "string" ? source.title : "",
    grade: typeof source.grade === "number" && Number.isFinite(source.grade) ? source.grade : null,
    subject: typeof source.subject === "string" ? source.subject : null,
    curriculum: typeof source.curriculum === "string" ? source.curriculum : null,
    learningObjectiveHint: typeof source.learningObjectiveHint === "string" ? source.learningObjectiveHint : "",
    lessonContent: typeof source.lessonContent === "string" ? source.lessonContent : "",
    objectives: objectives.map((objective) => ({
      id: typeof objective?.id === "string" ? objective.id : "",
      statement: typeof objective?.statement === "string" ? objective.statement : "",
      skills: Array.isArray(objective?.skills) ? objective.skills.map((skill) => String(skill)) : [],
    })),
    // Uploaded material is part of the source. Added only when present, so the hash of a
    // lesson without material is unchanged.
    ...(Array.isArray(source.materials) && source.materials.length > 0
      ? { materials: source.materials.map((material) => ({ filename: String(material?.filename ?? ""), text: String(material?.text ?? "") })) }
      : {}),
  });
}

/**
 * Deterministic source hash (FNV-1a over canonical JSON).
 *
 * No crypto dependency is assumed, and only allow-listed fields are included, so
 * the hash can never fold student identifiers into a stored value. Equal inputs
 * always produce the same hash; any allow-listed change produces a different one.
 */
export function lessonContextSourceHash(input: LessonContextSource): string {
  const canonical = canonicalSource(input);
  let hash = 0x811c9dc5;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `lcs1_${hash.toString(16).padStart(8, "0")}`;
}
