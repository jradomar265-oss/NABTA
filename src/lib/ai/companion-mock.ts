import {
  parseCompanionAnswer,
  type Companion,
  type CompanionAnswer,
  type CompanionInput,
  type CompanionRun,
} from "./companion";
import { pickLanguage } from "./language";
import { AiAnalysisError } from "./types";

/** What the mock says, in both interface languages. The lesson quote itself is never translated. */
const TEXT = {
  en: {
    tooShort: "I cannot explain this one yet because your lesson text is too short for me to work from. Ask your teacher to add more detail.", // i18n-ignore
    notCovered: "That is not covered in this lesson, so I would only be guessing. Try asking about the ideas in the lesson text, or ask your teacher.", // i18n-ignore
    goal: (objective: string) => ` The lesson goal is: ${objective}`,
    answer: (quote: string, goal: string) => `Your lesson says: "${quote}"${goal} Read that sentence again and find the part that answers your question.`,
    nextStep: "Try one example yourself, then check it against the sentence above.", // i18n-ignore
  },
  ar: {
    tooShort: "لا أستطيع أن أشرح هذا بعد، لأن نص درسك أقصر من أن أعتمد عليه. اطلب من معلمك أن يضيف تفاصيل أكثر.",
    notCovered: "هذا لا يتناوله الدرس، فإن أجبت عنه كنت أخمّن فقط. اسأل عن الأفكار الموجودة في نص الدرس، أو اسأل معلمك.",
    goal: (objective: string) => ` هدف الدرس: ${objective}`,
    answer: (quote: string, goal: string) => `يقول درسك: «${quote}»${goal} اقرأ هذه الجملة مرة أخرى، وابحث فيها عن الجزء الذي يجيب عن سؤالك.`,
    nextStep: "جرّب مثالًا واحدًا بنفسك، ثم قارنه بالجملة السابقة.",
  },
};

/**
 * Deterministic stand-in for the learning companion.
 *
 * It answers by finding the lesson sentence that shares the most words with the
 * question, then restating it plainly and offering a hint. When nothing overlaps it
 * refuses, which is the same behaviour a live model must show. It never touches an
 * answer key because it is never given one.
 */

const STOP_WORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "of", "to", "in", "on", "for", "and", "or",
  "how", "what", "why", "when", "does", "do", "did", "can", "could", "i", "my", "me", "you",
  "it", "this", "that", "these", "those", "with", "at", "be", "have", "has", "not", "but",
  "if", "so", "then", "there", "they", "them", "we", "our", "please", "help", "explain",
  // Arabic question and filler words, so an Arabic question matches on its ideas too.
  "ماذا", "لماذا", "كيف", "متى", "هل", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي", "على", "إلى", "الى", "عن", "من", "في",
  "اشرح", "ساعدني", "أريد", "اريد", "أفهم", "افهم", "معنى", "يعني", "الدرس",
]);

// "Help me understand this lesson" names no idea from the text, but it is about the lesson.
const ABOUT_THE_LESSON = /\b(understand|summar\w*|explain|overview|about|start)\b[^?]*\b(this|the) lesson\b/i;
const ABOUT_THE_LESSON_AR = /(أفهم|افهم|فهم|لخص|لخّص|ملخص|اشرح|شرح|عن|ابدأ|أبدأ)[^؟?]*(هذا الدرس|الدرس)/;

function words(text: string): string[] {
  return text
    .toLowerCase()
    // Arabic diacritics and the elongation mark carry no meaning for matching.
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[^a-z0-9/\s.ء-ي]/g, " ")
    .split(/\s+/)
    // Dots stay inside words ("3.5") but not at their edges, so "numerator." matches "numerator".
    .map((word) => word.replace(/^\.+|\.+$/g, ""))
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?؟])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

export const mockCompanion: Companion = {
  id: "mock",
  label: "Mock companion (deterministic, no model call)",
  isMock: true,

  async answer(input: CompanionInput): Promise<CompanionRun> {
    const started = Date.now();
    const lesson = input.lessonContent.trim();

    // Too little lesson text means there is nothing to ground an answer in. Say so
    // rather than producing a plausible-sounding guess.
    const t = pickLanguage(TEXT, input.locale);

    if (lesson.length < 80) {
      const result: CompanionAnswer = {
        answer: t.tooShort,
        refused: true,
        groundedIn: [],
        nextStep: "",
      };
      const parsed = parseCompanionAnswer(result, lesson || "x");
      if (!parsed.ok) throw new AiAnalysisError("The companion produced invalid output.", `mock:invalid: ${parsed.reason}`);
      return { result: parsed.value, provider: "mock", model: "deterministic-rules", durationMs: Date.now() - started, repaired: false, contextMissing: true };
    }

    // An @lesson reference appends "(Referenced lesson: <title>)". The title always shares
    // words with the lesson, so matching on it made an off-topic question ("are you going
    // to the mall? @fractions") look like a lesson question. Match the student's own words.
    const asked = input.question.replace(/\s*\(Referenced lesson: [^)]*\)\s*$/, "");
    const questionWords = new Set(words(asked));
    const candidates = sentences(lesson)
      .map((sentence) => {
        const overlap = words(sentence).filter((word) => questionWords.has(word));
        return { sentence, score: overlap.length };
      })
      .sort((left, right) => right.score - left.score);

    const best = candidates[0];

    // The sort is stable, so with no overlap `best` is the lesson's opening sentence.
    if (!best || (best.score === 0 && !ABOUT_THE_LESSON.test(asked) && !ABOUT_THE_LESSON_AR.test(asked))) {
      const refusal: CompanionAnswer = {
        answer: t.notCovered,
        refused: true,
        groundedIn: [],
        nextStep: "",
      };
      const parsed = parseCompanionAnswer(refusal, lesson);
      if (!parsed.ok) throw new AiAnalysisError("The companion produced invalid output.", `mock:invalid: ${parsed.reason}`);
      return { result: parsed.value, provider: "mock", model: "deterministic-rules", durationMs: Date.now() - started, repaired: false, contextMissing: false };
    }

    // Restate the best-matching lesson sentence, then hand the thinking back.
    const source = best.sentence.replace(/\s+/g, " ").trim();
    const quote = source.length > 160 ? `${source.slice(0, 157)}...` : source;

    const objective = input.objectives[0] ? t.goal(input.objectives[0]) : "";
    const answer: CompanionAnswer = {
      answer: t.answer(quote, objective),
      refused: false,
      groundedIn: [quote],
      nextStep: t.nextStep,
    };

    const parsed = parseCompanionAnswer(answer, lesson);
    if (!parsed.ok) {
      throw new AiAnalysisError("The companion produced invalid output.", `mock:invalid: ${parsed.reason}`);
    }

    return { result: parsed.value, provider: "mock", model: "deterministic-rules", durationMs: Date.now() - started, repaired: false, contextMissing: false };
  },
};
