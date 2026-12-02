import assert from "node:assert/strict";
import { mockLessonContextGenerator } from "../../src/lib/ai/lesson-context-mock";
import type { LessonContextSource } from "../../src/lib/ai/lesson-context";

const base: LessonContextSource = {
  lessonId: "e1000000-0000-4000-8000-000000000001",
  title: "Fractions",
  grade: 6,
  subject: "Mathematics",
  curriculum: null,
  learningObjectiveHint: "Understand equal parts.",
  lessonContent: "A fraction represents equal parts of a whole.",
  materials: [{ filename: "fractions.txt", text: "Denominator: the number of equal parts in the whole." }],
  objectives: [{ id: "o1", statement: "Explain fractions", skills: ["explaining"] }],
};

async function main() {
  const first = await mockLessonContextGenerator.generate(base);
  const second = await mockLessonContextGenerator.generate(base);
  assert.deepEqual(first.context, second.context);
  assert.deepEqual(first.run, second.run);
  assert.ok(first.context.facts.some((fact) => /denominator/i.test(fact.term)), "material fact was not included");
  console.log("PHASE9_CONTEXT_HANDOFF=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });
