/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * C2 — classroom-scoped evidence attribution tests.
 *
 * Proves that the composite relationship
 * classroom membership + assigned lesson→assessment
 * excludes another classroom's submissions, while preserving single-class behavior.
 */
const fs = require("node:fs");
const path = require("node:path");
const { scopeEvidenceToClassroom } = require("../../.check-build/learning/classroom-evidence.js");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const CLASS_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const CLASS_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";
const LESSON_SHARED = "3f2504e0-4f89-41d3-9a0c-0305e82c3310";
const ASSESSMENT = "3f2504e0-4f89-41d3-9a0c-0305e82c3320";
const STUDENT_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3331";
const STUDENT_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3332";
const ASSESSMENTS = [{ id: ASSESSMENT, lessonId: LESSON_SHARED }];
const SUBMISSIONS = [
  { id: "submission-a", studentId: STUDENT_A, assessmentId: ASSESSMENT },
  { id: "submission-b", studentId: STUDENT_B, assessmentId: ASSESSMENT },
];
const common = { lessonIds: [LESSON_SHARED], assessments: ASSESSMENTS };

// Two classrooms share the same lesson; each scope sees only its own student.
const a = scopeEvidenceToClassroom({ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: SUBMISSIONS });
const b = scopeEvidenceToClassroom({ ...common, classroomId: CLASS_B, memberStudentIds: [STUDENT_B], submissions: SUBMISSIONS });
check(a.ok && a.submissions.length === 1 && a.submissions[0].studentId === STUDENT_A, "classroom A must only include A submissions");
check(b.ok && b.submissions.length === 1 && b.submissions[0].studentId === STUDENT_B, "classroom B must only include B submissions");
check(a.ok && a.excludedNonMemberSubmissions === 1, "A must report the excluded B submission");
check(b.ok && b.excludedNonMemberSubmissions === 1, "B must report the excluded A submission");

// A non-member cannot contribute simply by having a submission on the assessment.
const intruder = { id: "submission-intruder", studentId: "3f2504e0-4f89-41d3-9a0c-0305e82c3399", assessmentId: ASSESSMENT };
const intruderScope = scopeEvidenceToClassroom({ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: [...SUBMISSIONS, intruder] });
check(intruderScope.ok && intruderScope.submissions.length === 1 && intruderScope.submissions[0].studentId === STUDENT_A, "a non-member submission must be excluded");

// Empty classroom evidence is safe and empty.
const empty = scopeEvidenceToClassroom({ classroomId: CLASS_A, lessonIds: [LESSON_SHARED], memberStudentIds: [], assessments: ASSESSMENTS, submissions: [] });
check(empty.ok && empty.submissions.length === 0 && empty.assessmentIds.length === 1, "empty membership/evidence must produce an empty safe scope");

// Single-class behavior remains correct.
const single = scopeEvidenceToClassroom({ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: [SUBMISSIONS[0]] });
check(single.ok && single.submissions.length === 1 && single.submissions[0].id === "submission-a", "single-class evidence must remain intact");

// Missing/inconsistent/ambiguous relationships fail closed.
const invalidCases = [
  [{ ...common, classroomId: "", memberStudentIds: [STUDENT_A], submissions: [] }, "missing classroom id"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], assessments: [], submissions: [SUBMISSIONS[0]] }, "submission without assessment"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], assessments: [{ id: ASSESSMENT, lessonId: "3f2504e0-4f89-41d3-9a0c-0305e82c3399" }], submissions: [] }, "assessment lesson not assigned"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], assessments: [ASSESSMENTS[0], ASSESSMENTS[0]], submissions: [] }, "duplicate assessment"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: [SUBMISSIONS[0], SUBMISSIONS[0]] }, "duplicate submission"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: [{ id: "", studentId: STUDENT_A, assessmentId: ASSESSMENT }] }, "missing submission identity"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: [{ id: "x", studentId: "", assessmentId: ASSESSMENT }] }, "missing student identity"],
  [{ ...common, classroomId: CLASS_A, memberStudentIds: [STUDENT_A], submissions: [{ id: "x", studentId: STUDENT_A, assessmentId: "3f2504e0-4f89-41d3-9a0c-0305e82c3399" }] }, "unknown assessment reference"],
];
for (const [input, label] of invalidCases) {
  const result = scopeEvidenceToClassroom(input);
  check(result.ok === false && result.reason.length > 0, `${label} must fail closed`);
}

// Integration contract: the analysis core must use the scoped helper and the
// teacher-owned classroom check BEFORE loading evidence.
const core = fs.readFileSync(path.join(__dirname, "..", "..", "src", "lib", "server", "ai-actions", "analysis-core.ts"), "utf8");
check(core.includes("scopeEvidenceToClassroom"), "analysis core must use the classroom evidence scope");
check(core.includes("memberStudentIds"), "analysis core must pass classroom membership into the scope");
check(core.includes('.eq("teacher_id", user.id)'), "analysis core must scope the classroom to the owning teacher");
check(core.indexOf("const scopedEvidence = scopeEvidenceToClassroom") > core.indexOf('.eq("teacher_id", user.id)'), "classroom ownership check must precede evidence loading");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log("PASSED: C2 classroom evidence isolation (shared lesson split, non-member exclusion, empty/single-class behavior, fail-closed relationships)");
