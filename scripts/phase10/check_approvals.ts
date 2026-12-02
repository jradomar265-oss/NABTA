import assert from "node:assert/strict";

import {
  canonicalJson,
  checkApproval,
  inputHash,
  planHash,
  type ApprovalRecord,
} from "../../src/lib/agent/approvals";

const plan = {
  summary: "Read-only investigation plan.",
  steps: [{ id: "s1", toolId: "classroom.roster_summary", input: { classroomId: "b1000000-0000-4000-8000-000000000001" } }],
};
const expected = {
  runId: "run-1",
  planRevision: 2,
  stepId: "s1",
  toolId: "classroom.roster_summary",
  planHash: planHash(plan),
  inputHash: inputHash("classroom.roster_summary", { classroomId: "b1000000-0000-4000-8000-000000000001" }),
};
const now = new Date("2026-12-01T00:00:00Z");
const base: ApprovalRecord = {
  run_id: expected.runId,
  plan_revision: expected.planRevision,
  step_id: expected.stepId,
  tool_id: expected.toolId,
  plan_hash: expected.planHash,
  input_hash: expected.inputHash,
  status: "approved",
  approved_by: "teacher-a",
  expires_at: "2026-12-01T01:00:00Z",
  consumed_at: null,
};

assert.equal(checkApproval(base, expected, now).ok, true);
assert.equal(checkApproval({ ...base, expires_at: "2026-11-30T23:59:59Z" }, expected, now).ok, false);
assert.deepEqual(checkApproval({ ...base, consumed_at: "2026-12-01T00:10:00Z" }, expected, now), { ok: false, reason: "replay" });
assert.deepEqual(checkApproval({ ...base, status: "pending" }, expected, now), { ok: false, reason: "not_approved" });
assert.deepEqual(checkApproval({ ...base, approved_by: null }, expected, now), { ok: false, reason: "not_approved" });
assert.deepEqual(checkApproval({ ...base, expires_at: "not-a-date" }, expected, now), { ok: false, reason: "expired" });
assert.deepEqual(checkApproval({ ...base, plan_hash: "tampered" }, expected, now), { ok: false, reason: "plan_hash_mismatch" });
assert.deepEqual(checkApproval({ ...base, input_hash: "tampered" }, expected, now), { ok: false, reason: "input_hash_mismatch" });
assert.deepEqual(checkApproval({ ...base, step_id: "s2" }, expected, now), { ok: false, reason: "step_mismatch" });

const reordered = { steps: plan.steps, summary: plan.summary };
assert.equal(canonicalJson(plan), canonicalJson(reordered));
assert.equal(planHash(plan), planHash(reordered));
console.log("APPROVAL_EXPIRY=PASS");
console.log("APPROVAL_REPLAY=PASS");
console.log("APPROVAL_PLAN_TAMPERING=PASS");
console.log("APPROVAL_INPUT_TAMPERING=PASS");
console.log("APPROVAL_CONTRACT=PASS");
