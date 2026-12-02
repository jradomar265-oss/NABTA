/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * C1 — teacher-visible student names via the class_students RPC.
 *
 * The helper is tested with a fake RPC at the same boundary the database enforces:
 * owner-only, student-role-only, two returned columns. Integration checks ensure no
 * teacher path falls back to direct profiles access.
 */
const fs = require("node:fs");
const path = require("node:path");
const { loadClassroomStudentNames } = require("../../.check-build/teacher/classroom-students.js");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const CLASS_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const CLASS_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";

function fakeClient(responses, calls = []) {
  return {
    async rpc(name, args) {
      calls.push({ name, args });
      const response = responses[args.p_classroom_id];
      if (!response) return { data: null, error: { message: "not authorized for this classroom" } };
      if (response.error) return { data: null, error: { message: response.error } };
      return { data: response.rows, error: null };
    },
  };
}

(async () => {
  // Authorized teacher sees names, sorted, with a safe fallback for a blank name.
  const calls = [];
  const client = fakeClient({
    [CLASS_A]: { rows: [
      { student_id: "s2", display_name: "Zed" },
      { student_id: "s1", display_name: "Amy" },
      { student_id: "s3", display_name: "" },
    ] },
  }, calls);
  const own = await loadClassroomStudentNames(client, [CLASS_A]);
  check(own.ok, "authorized teacher must receive names");
  check(own.ok && own.students.map((student) => student.displayName).join(",") === "Amy,Student,Zed", "names must be sorted with safe fallback");
  check(own.ok && own.byStudentId.get("s1") === "Amy", "student id must map to display name");
  check(calls.length === 1 && calls[0].name === "class_students", "helper must call the class_students RPC");

  // Duplicate classroom ids must not duplicate RPC calls.
  const dedupeCalls = [];
  await loadClassroomStudentNames(fakeClient({ [CLASS_A]: { rows: [] } }, dedupeCalls), [CLASS_A, CLASS_A]);
  check(dedupeCalls.length === 1, "duplicate classroom ids must be de-duplicated");

  // Another teacher's classroom: RPC authorization error must fail closed, no rows.
  const other = await loadClassroomStudentNames(fakeClient({ [CLASS_A]: { rows: [] } }), [CLASS_B]);
  check(!other.ok, "other teacher's classroom must be rejected");
  check(!other.ok && other.reason.length > 0, "rejection must have a safe reason");

  // Student caller: the RPC ownership gate rejects; the helper must not return names.
  const studentCall = await loadClassroomStudentNames(fakeClient({ [CLASS_A]: { error: "not authorized for this classroom" } }), [CLASS_A]);
  check(!studentCall.ok, "student caller must be denied by the teacher-only RPC");

  // Empty classroom is safe.
  const empty = await loadClassroomStudentNames(fakeClient({ [CLASS_A]: { rows: [] } }), [CLASS_A]);
  check(empty.ok && empty.students.length === 0, "empty classroom must produce an empty safe result");
  const noClassrooms = await loadClassroomStudentNames(fakeClient({}), []);
  check(noClassrooms.ok && noClassrooms.students.length === 0, "no classroom ids must produce an empty safe result");

  // Integration: no teacher-facing path may query profiles directly for names.
  const root = path.join(__dirname, "..", "..");
  const files = [
    "src/app/teacher/analytics/page.tsx",
    "src/app/teacher/classrooms/[classroomId]/page.tsx",
    "src/lib/server/ai-actions/analysis-core.ts",
  ];
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    check(source.includes("loadClassroomStudentNames") || file.includes("analysis-core"), `${file} must use the trusted name loader`);
    check(!/from\("profiles"\)/.test(source), `${file} must not query profiles directly`);
    check(!source.includes("profiles(display_name)"), `${file} must not join profiles directly`);
  }
  const analytics = fs.readFileSync(path.join(root, "src/app/teacher/analytics/page.tsx"), "utf8");
  check(analytics.includes("loadClassroomStudentNames(supabase, scopedClassroomIds)"), "analytics must use the scoped name loader");
  const classroom = fs.readFileSync(path.join(root, "src/app/teacher/classrooms/[classroomId]/page.tsx"), "utf8");
  check(classroom.includes("loadClassroomStudentNames(supabase, [classroomId])"), "classroom page must use the scoped name loader");

  if (failures.length) {
    console.log("FAILED");
    for (const failure of failures) console.log(" -", failure);
    process.exit(1);
  }
  console.log("PASSED: C1 teacher-visible names (owner RPC, cross-class/student denial, fallback, empty, no direct profiles reads)");
})();
