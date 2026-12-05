import type { GeneratedQuestion } from "../../src/lib/ai/challenge";

/** Works out fraction questions exactly, so a wrong answer key is found without trusting a model. */
const value = (text: string): number | null => {
  const match = /^\s*(\d+)(?:\s*\/\s*(\d+))?(?:\s+is (?:greater|larger|bigger))?\s*$/.exec(text);
  return match ? Number(match[1]) / Number(match[2] ?? 1) : null;
};
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** "ok", "wrong", or null when the question is not one this can calculate. */
export function checkKey(question: GeneratedQuestion): "ok" | "wrong" | null {
  const fractions = [...question.prompt.matchAll(/(\d+)\/(\d+)/g)].map((match) => ({ value: Number(match[1]) / Number(match[2]), below: Number(match[2]) }));
  if (fractions.length !== 2 || question.kind !== "multiple_choice") return null;
  const [a, b] = fractions;
  const options = question.options.map(value);
  let right: (option: number | null, index: number) => boolean;
  // Options written as whole steps cannot be calculated here.
  if (options.every((option) => option === null) || /first step|should you do first/i.test(question.prompt)) return null;
  if (/common denominator (you|should|for|would|when|is|can)|is the (least |lowest )?common denominator|is their common denominator|what common denominator/i.test(question.prompt) && !/sum|result/i.test(question.prompt)) {
    right = (option) => option !== null && option % a.below === 0 && option % b.below === 0;
    // "Least" or "smallest" leaves one answer even when several options would work.
    if (/least|lowest|smallest/i.test(question.prompt)) {
      const smallest = Math.min(...options.filter((option): option is number => option !== null && option % a.below === 0 && option % b.below === 0));
      right = (option) => option === smallest;
    }
  } else if (/sum|result of adding|\+|what (is|do you get).*add/i.test(question.prompt)) {
    right = (option) => option !== null && same(option, a.value + b.value);
  } else if (/greater|larger|bigger/i.test(question.prompt)) {
    right = (option, index) => (same(a.value, b.value) ? /equal/i.test(question.options[index]) : option !== null && same(option, Math.max(a.value, b.value)));
  } else return null;
  const correct = question.options.flatMap((_, index) => (right(options[index], index) ? [index] : []));
  return correct.length === 1 && correct[0] === question.correctIndex ? "ok" : "wrong";
}