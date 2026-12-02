/* eslint-disable @typescript-eslint/no-require-imports -- compiled CommonJS check */
const { resolveLessonReference, questionWithReferencedLesson } = require("../../.check-build/learning/lesson-reference.js");

let checks = 0;
const failures = [];
function check(ok, message) {
  checks += 1;
  if (!ok) failures.push(message);
}

const lessons = [
  { assignmentId: "a-1", lessonId: "l-1", title: "Energy Pyramids" },
  { assignmentId: "a-2", lessonId: "l-2", title: "Energy" },
  { assignmentId: "a-3", lessonId: "l-3", title: "Photosynthesis" },
  { assignmentId: "a-4", lessonId: "l-4", title: "Duplicate Title" },
  { assignmentId: "a-5", lessonId: "l-5", title: "Duplicate Title" },
];

let result = resolveLessonReference("Explain the water cycle.", lessons);
check(result.status === "none", "no @ reference yields none");

result = resolveLessonReference("Help me understand @Energy Pyramids please.", lessons);
check(result.status === "resolved" && result.lesson.lessonId === "l-1", "spaces in lesson title resolve");
check(result.status === "resolved" && result.question === "Help me understand please.", "resolved reference is removed from the question");

result = resolveLessonReference("Explain @energy pyramids like I am a beginner.", lessons);
check(result.status === "resolved" && result.lesson.lessonId === "l-1", "reference matching is case-insensitive");

result = resolveLessonReference("What is @Energy?", lessons);
check(result.status === "resolved" && result.lesson.lessonId === "l-2", "longest matching title wins");

result = resolveLessonReference("Explain @Energy Pyramids, please.", lessons);
check(result.status === "resolved" && result.lesson.lessonId === "l-1", "punctuation terminates the title");

result = resolveLessonReference("Explain @Volcanoes.", lessons);
check(result.status === "not_found", "unknown reference is not_found");

result = resolveLessonReference("Explain @Duplicate Title.", lessons);
check(result.status === "ambiguous", "duplicate lesson titles are ambiguous");

result = resolveLessonReference("Email me @test please.", lessons);
check(result.status === "not_found", "unrelated @ text is not treated as authorization");

result = resolveLessonReference("Explain @Energy Pyramids and @Photosynthesis.", lessons);
check(result.status === "resolved" && result.lesson.lessonId === "l-1", "first valid reference resolves deterministically");

const generic = questionWithReferencedLesson("Help me understand", "Energy Pyramids");
check(generic.includes("Energy Pyramids"), "generic referenced question keeps the lesson title");
check(generic.startsWith("Help me understand"), "generic referenced question preserves the student wording");
check(questionWithReferencedLesson("", "Energy Pyramids") === 'Explain the lesson "Energy Pyramids"', "empty referenced question falls back to an explicit lesson prompt");
check(questionWithReferencedLesson("What is energy?", "Energy Pyramids").includes("Referenced lesson: Energy Pyramids"), "referenced lesson context is explicit");

check(!JSON.stringify(result).includes("answerKey") && !JSON.stringify(result).includes("studentId"), "resolver does not synthesize sensitive data");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log(`PASSED: ${checks} lesson-reference checks (spaces, case, ambiguity, boundaries, lesson context, authorization-neutral output)`);
