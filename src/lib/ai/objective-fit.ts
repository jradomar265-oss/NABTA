import type { ChallengeObjective, GeneratedQuestion } from "./challenge";

/**
 * A fixed-rules check that a practice question practises its own objective, for the case
 * the AI reviewer has missed (evaluation case N5: "Which fraction is greater: 5/8 or 3/4?"
 * passed as practice for "Add fractions with different denominators").
 *
 * It only acts on objectives that name a mathematical operation. A question is off its
 * objective when it names an operation and none of the operations its objective names.
 * Anything else (science, reading, an objective with no operation, a question that names
 * no operation) is left to the reviewer: the rule never guesses.
 *
 * Words that every word problem uses whatever its operation are not counted:
 * "in total" ("4 baskets of 5 apples: how many in total?" is multiplication; it was
 * refused live as addition, Dec 2026) and "more than" / "less than" ("how many more
 * than" is subtraction).
 */
const SKILLS: Record<string, RegExp> = {
  add: /\b(add|adds|adding|addition|sum|plus)\b|\+|(?:^|[\s(])(?:اجمع|جمع|يجمع|نجمع|الجمع|مجموع|زائد)(?=$|[\s.,،؟?!:;)])/i,
  subtract: /\b(subtract|subtracts|subtracting|subtraction|minus|difference|take away)\b|−|(?:^|[\s(])(?:اطرح|طرح|يطرح|نطرح|الطرح|ناقص)(?=$|[\s.,،؟?!:;)])/i,
  multiply: /\b(multiply|multiplies|multiplying|multiplication|product|times)\b|×|(?:^|[\s(])(?:اضرب|ضرب|يضرب|نضرب|الضرب|حاصل ضرب)(?=$|[\s.,،؟?!:;)])/i,
  divide: /\b(divide|divides|dividing|division|quotient)\b|÷|(?:^|[\s(])(?:اقسم|قسمة|يقسم|نقسم|القسمة|خارج قسمة)(?=$|[\s.,،؟?!:;)])/i,
  compare: /\b(compare|compares|comparing|comparison|greater|greatest|larger|largest|bigger|biggest|smaller|smallest|order from|in order)\b|[<>]|(?:^|[\s(])(?:قارن|يقارن|نقارن|المقارنة|أكبر|أصغر|رتّب|رتب|ترتيب)(?=$|[\s.,،؟?!:;)])/i,
};

function skillsIn(raw: string): Set<string> {
  // "How much larger is 3/4 than 1/2?" asks for a difference, as "how many more than" does.
  const text = raw.replace(/\bhow much (larger|greater|bigger|smaller|less)\b[^?]*\bthan\b/gi, "difference");
  return new Set(Object.entries(SKILLS).filter(([, pattern]) => pattern.test(text)).map(([skill]) => skill));
}

/** Why the question is off its objective, in words the generator can act on, or null. */
export function offObjective(question: GeneratedQuestion, objectives: ChallengeObjective[]): string | null {
  const objective = objectives.find((item) => item.id === question.objectiveId);
  if (!objective) return null;
  const wanted = skillsIn(`${objective.statement} ${(objective.skills ?? []).join(" ")}`);
  if (wanted.size === 0) return null;
  const asked = skillsIn(question.prompt);
  if (asked.size === 0 || [...asked].some((skill) => wanted.has(skill))) return null;
  return `"${question.prompt}" practises ${[...asked].join(" and ")}, but its objective is about ${[...wanted].join(" and ")}`;
}
