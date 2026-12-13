import type { EducationContext } from "../education/context";
import type { Locale } from "./language";

import { z } from "zod";

import { alignMisconceptions } from "./misconceptions";

/** A question as it will be stored. Note: no correctness flag — that is answer_keys only. */
export type Difficulty = "easy" | "medium" | "hard";

export type ChallengeRequirements = {
  /** Ask for exactly this many questions when possible. */
  questionCount?: number;
  /** Preferred spread of difficulty labels, e.g. { easy: 1, medium: 2 }. */
  difficultyMix?: Partial<Record<Difficulty, number>>;
  /** Preferred spread of question types, so a follow-up can mirror the first check. */
  kindMix?: Partial<Record<"multiple_choice" | "true_false", number>>;
  /** Prompts that must not be reused, so a follow-up is a fresh check. */
  avoidPrompts?: string[];
  /** The misunderstanding this practice should address, taken from class results. */
  focus?: string;
  /**
   * Diagnostic mode: aim for this many questions on every objective, so each student's
   * mastery of each objective rests on more than one answer.
   */
  perObjective?: number;
};

export type GeneratedQuestion = {
  prompt: string;
  kind: "multiple_choice" | "true_false";
  options: string[];
  correctIndex: number;
  explanation: string;
  objectiveId: string;
  difficulty: Difficulty;
  /** Per option, the misunderstanding that leads a student to choose it; "" for the correct one. */
  misconceptions?: string[];
};

export type GeneratedChallenge = { questions: GeneratedQuestion[] };

export type ChallengeObjective = { id: string; statement: string; skills: string[] };

/** Teacher-approved private lesson context, already validated before it reaches a prompt. */
export type ChallengeLessonContext = {
  overview: string;
  concepts: string[];
  facts: { term: string; definition: string; source: "lesson" | "objective" | "context" }[];
  misconceptions: string[];
  assessableConcepts: string[];
};

export type ChallengeInput = {
  title: string;
  content: string;
  objectives: ChallengeObjective[];
  requirements?: ChallengeRequirements;
  /** Grade, subject and curriculum. Optional; prompts fall back to neutral wording. */
  context?: EducationContext | null;
  /**
   * Approved Phase-1 private lesson context. Optional and already bounded by the
   * lesson-context schema; prompts additionally cap/sanitize it. The Mock generator
   * intentionally ignores it so deterministic output is unchanged.
   */
  lessonContext?: ChallengeLessonContext | null;
  /** Interface language of the teacher who asked; questions are written in it. Defaults to English. */
  locale?: Locale;
};

export type ChallengeRun = {
  challenge: GeneratedChallenge;
  provider: string;
  model: string;
  durationMs: number;
  repaired: boolean;
};

export interface ChallengeGenerator {
  readonly id: string;
  readonly label: string;
  readonly isMock: boolean;
  generate(input: ChallengeInput): Promise<ChallengeRun>;
}

const TRUE_WORDS = new Set(["true", "صح", "صحيح", "صواب"]);
const FALSE_WORDS = new Set(["false", "خطأ", "خطا", "غلط"]);

/** "1" for 1, and the usual spellings of true/false, are read as meant; nothing else changes. */
function normaliseQuestion(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  const question = { ...(value as Record<string, unknown>) };
  if (typeof question.correctIndex === "string" && /^\d$/.test(question.correctIndex.trim())) question.correctIndex = Number(question.correctIndex.trim());
  if (question.kind === "true_false" && Array.isArray(question.options) && question.options.length === 2) {
    const [first, second] = question.options.map((option) => (typeof option === "string" ? option.trim().toLowerCase() : ""));
    if (TRUE_WORDS.has(first) && FALSE_WORDS.has(second)) question.options = ["True", "False"];
  }
  return alignMisconceptions(question);
}

const questionSchema = z.preprocess(normaliseQuestion, z
  .object({
    prompt: z.string().trim().min(10).max(600),
    kind: z.enum(["multiple_choice", "true_false"]),
    options: z.array(z.string().trim().min(1).max(120)).min(2).max(6),
    correctIndex: z.number().int().min(0).max(5),
    explanation: z.string().trim().min(10).max(600),
    objectiveId: z.string().uuid(),
    difficulty: z.enum(["easy", "medium", "hard"]),
    misconceptions: z.array(z.string().trim().max(200)).max(6).optional(),
  })
  .superRefine((question, ctx) => {
    if (question.correctIndex >= question.options.length) {
      ctx.addIssue({ code: "custom", message: "correctIndex points past the last option" });
    }
    if (question.misconceptions) {
      if (question.misconceptions.length !== question.options.length) {
        ctx.addIssue({ code: "custom", message: "misconceptions must have one entry per option" });
      } else if (question.misconceptions[question.correctIndex] !== "") {
        ctx.addIssue({ code: "custom", message: "the correct option's misconception must be an empty string" });
      } else if (question.misconceptions.some((note, index) => index !== question.correctIndex && note.length < 5)) {
        ctx.addIssue({ code: "custom", message: "every wrong option needs a short misconception" });
      }
    }
    const normalised = question.options.map((option) => option.trim().toLowerCase());
    if (new Set(normalised).size !== normalised.length) {
      ctx.addIssue({ code: "custom", message: "options must be distinct" });
    }
    if (question.kind === "true_false") {
      if (
        question.options.length !== 2 ||
        question.options[0] !== "True" ||
        question.options[1] !== "False"
      ) {
        ctx.addIssue({
          code: "custom",
          message: 'a true/false question must use exactly ["True", "False"]',
        });
      }
    }
  }));

/**
 * Normalises a prompt for duplicate detection without destroying mathematical
 * meaning: case/whitespace and sentence punctuation are ignored, but digits,
 * letters, operators (+, -, =, <, >, %, /) and parentheses are preserved. A
 * decimal point or thousands comma between digits is also preserved.
 */
function normalisePromptForComparison(prompt: string): string {
  return prompt
    .normalize("NFKC")
    .toLowerCase()
    .replace(/["'“”‘’`?!;؟؛]/g, "")
    .replace(/،/g, " ")
    // Remove sentence period/comma/colon only when it is not part of a number or
    // ratio (e.g. 0.5, 1,000 and 2:1 keep their meaningful symbols).
    .replace(/(?<!\d)[.,:]|[.,:](?!\d)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** School questions need no links, so one in the output most likely came from text planted in a lesson. */
const CONTACT = /https?:\/\/|www\.|[\w.-]+@[\w-]+\.\w|\b[a-z0-9-]{2,}\.(com|net|org|info|app|site|online|link|xyz|ae|sa|example)\b/i;

const challengeSchema = z.object({
  // Diagnostic challenges hold up to 3 questions for each of at most 8 objectives.
  questions: z.array(questionSchema).min(1, "no questions were produced").max(24),
});

export type ParsedChallenge = z.infer<typeof challengeSchema>;

export type ChallengeParseResult =
  | { ok: true; value: GeneratedChallenge }
  | { ok: false; reason: string };

export type ChallengeValidationOptions = {
  /**
   * When true, every allowed/approved objective must be referenced by at least one
   * generated question. Defaults to false so direct parser callers keep the
   * historical contract; challenge generators opt in.
   */
  requireAllObjectives?: boolean;
  /** Exact expected counts; when supplied, generated labels must match. */
  requiredDifficultyMix?: Partial<Record<Difficulty, number>>;
  /** Every allowed objective must have at least this many questions. */
  minPerObjective?: number;
};

/** Objective ids with fewer than `min` questions, in required order. */
export function thinObjectiveIds(
  questions: Pick<GeneratedQuestion, "objectiveId">[],
  requiredObjectiveIds: string[],
  min: number,
): string[] {
  const counts = new Map<string, number>();
  for (const question of questions) counts.set(question.objectiveId, (counts.get(question.objectiveId) ?? 0) + 1);
  return requiredObjectiveIds.filter((objectiveId) => (counts.get(objectiveId) ?? 0) < min);
}

/** Objective ids that have no question, in required order. */
export function missingObjectiveIds(
  questions: Pick<GeneratedQuestion, "objectiveId">[],
  requiredObjectiveIds: string[],
): string[] {
  const present = new Set(questions.map((question) => question.objectiveId));
  return requiredObjectiveIds.filter((objectiveId) => !present.has(objectiveId));
}

/**
 * Validates a generated challenge, including grounding: every question must point
 * at an objective the teacher actually approved for this lesson. When
 * `requireAllObjectives` is set, every approved objective must also be covered.
 */
export function parseChallenge(
  raw: unknown,
  allowedObjectiveIds: string[],
  options: ChallengeValidationOptions = {},
): ChallengeParseResult {
  let candidate: unknown = raw;

  if (typeof raw === "string") {
    const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    try {
      candidate = JSON.parse(text);
    } catch {
      return { ok: false, reason: "the response was not valid JSON" };
    }
  }

  if (candidate === null || typeof candidate !== "object") {
    return { ok: false, reason: "the response was not a JSON object" };
  }

  const record = candidate as Record<string, unknown>;
  const shape = Array.isArray(record.questions) ? record : record.challenge;

  const parsed = challengeSchema.safeParse(shape);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.join(".") || "response";
    return { ok: false, reason: `${where}: ${first?.message ?? "did not match the required schema"}` };
  }

  const allowed = new Set(allowedObjectiveIds);

  // Duplicate/contradictory-question guard: the same prompt (ignoring case,
  // whitespace and sentence punctuation) must not appear twice in one assessment,
  // even when options/answers differ. Mathematical symbols are preserved.
  const seenPrompts = new Set<string>();
  for (const question of parsed.data.questions) {
    const key = normalisePromptForComparison(question.prompt);
    if (seenPrompts.has(key)) {
      return { ok: false, reason: "two questions ask the same thing; every question must be distinct" };
    }
    seenPrompts.add(key);
  }

  if (parsed.data.questions.some((question) => CONTACT.test([question.prompt, question.explanation, ...question.options].join("\n")))) {
    return { ok: false, reason: "a question contains a web address or contact details" };
  }

  const ungrounded = parsed.data.questions.find((question) => !allowed.has(question.objectiveId));
  if (ungrounded) {
    return { ok: false, reason: `a question referenced an objective that is not approved for this lesson` };
  }

  if (options.requiredDifficultyMix) {
    const expected = {
      easy: options.requiredDifficultyMix.easy ?? 0,
      medium: options.requiredDifficultyMix.medium ?? 0,
      hard: options.requiredDifficultyMix.hard ?? 0,
    };
    const expectedTotal = expected.easy + expected.medium + expected.hard;
    const invalidCount = Object.values(expected).some((count) => !Number.isInteger(count) || count < 0);
    if (invalidCount) {
      return { ok: false, reason: "the requested difficulty mix is invalid for this question count" };
    }
    if (expectedTotal !== parsed.data.questions.length) {
      return { ok: false, reason: `expected exactly ${expectedTotal} questions, got ${parsed.data.questions.length}` };
    }
    const actual = { easy: 0, medium: 0, hard: 0 };
    for (const question of parsed.data.questions) actual[question.difficulty] += 1;
    if (actual.easy !== expected.easy || actual.medium !== expected.medium || actual.hard !== expected.hard) {
      return {
        ok: false,
        reason: `the difficulty mix did not match the approved mix (expected ${expected.easy} easy/${expected.medium} medium/${expected.hard} hard; got ${actual.easy}/${actual.medium}/${actual.hard})`,
      };
    }
  }
  if (options.minPerObjective && options.minPerObjective > 1) {
    const thin = thinObjectiveIds(parsed.data.questions, allowedObjectiveIds, options.minPerObjective);
    if (thin.length > 0) {
      return {
        ok: false,
        reason: `every objective needs ${options.minPerObjective} questions; ${thin.length} objective${thin.length === 1 ? " has" : "s have"} fewer`,
      };
    }
  }
  if (options.requireAllObjectives) {
    const missing = missingObjectiveIds(parsed.data.questions, allowedObjectiveIds);
    if (missing.length > 0) {
      return {
        ok: false,
        reason: `the response did not include a question for every approved objective (${missing.length} objective${missing.length === 1 ? "" : "s"} missing)`,
      };
    }
  }

  return { ok: true, value: { questions: parsed.data.questions } };
}
