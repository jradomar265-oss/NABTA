/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Focused regression checks for destructive challenge regeneration protection.
 *
 *   node scripts/ai/check_assessment_regeneration.cjs
 *
 * Unit-tests the pure safety decision and statically verifies the server action
 * applies it before any AI call or destructive mutation, plus a conditional
 * status='draft' update for approval/publish races.
 */
const fs = require("node:fs");
const path = require("node:path");

const { regenerationBlockReason } = require("../../.check-build/learning/assessment-protection.js");

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const state = (overrides) => ({
  assessmentId: null,
  status: null,
  submissionCount: 0,
  verified: true,
  ...overrides,
});

// ---- Decision matrix --------------------------------------------------------
check(regenerationBlockReason(state({})) === null, "no assessment must be safe to generate");

check(regenerationBlockReason(state({ assessmentId: "a1", status: "draft", submissionCount: 0 })) === null, "an unattempted draft must be safe to regenerate");

const published = regenerationBlockReason(state({ assessmentId: "a1", status: "published" }));
check(typeof published === "string" && /published/i.test(published), "a published assessment must be blocked with a published reason");

const approved = regenerationBlockReason(state({ assessmentId: "a1", status: "approved" }));
check(typeof approved === "string" && /approved/i.test(approved), "an approved assessment must be blocked with an approved reason");

const attempted = regenerationBlockReason(state({ assessmentId: "a1", status: "draft", submissionCount: 1 }));
check(typeof attempted === "string" && /student attempt/i.test(attempted), "a draft with a student submission must be blocked");

check(
  typeof regenerationBlockReason(state({ assessmentId: "a1", status: "draft", submissionCount: 3 })) === "string",
  "any positive submission count must be blocked",
);
check(
  /3 student attempts/.test(regenerationBlockReason(state({ assessmentId: "a1", status: "draft", submissionCount: 3 }))),
  "the block reason must include the submission count",
);
check(
  typeof regenerationBlockReason(state({ assessmentId: "a1", status: "draft", submissionCount: null })) === "string",
  "an unverifiable submission count must fail closed",
);
check(
  typeof regenerationBlockReason(state({ verified: false })) === "string",
  "a failed safety lookup must fail closed",
);
check(
  typeof regenerationBlockReason(state({ assessmentId: "a1", status: "mystery" })) === "string",
  "an unknown non-draft status must be blocked",
);
check(
  /nothing was changed/i.test(regenerationBlockReason(state({ assessmentId: "a1", status: "published" }))),
  "the block reason must state that nothing was changed",
);

// ---- Server-action contract -------------------------------------------------
const actionPath = path.join(__dirname, "..", "..", "src", "lib", "server", "ai-actions", "assessments-core.ts");
const action = fs.readFileSync(actionPath, "utf8");

check(action.includes("regenerationBlockReason"), "the action must use the shared protection decision");
check(action.includes("loadRegenerationState"), "the action must load assessment status and submission state");
check(action.includes('.from("submissions")'), "submission existence must be queried");
check(action.includes(".eq(\"assessment_id\", assessmentId)"), "submission lookup must be scoped to the assessment");

const earlyGuard = action.indexOf("const earlyBlock = regenerationBlockReason");
const generateCall = action.indexOf("generator.generate({");
const lateGuard = action.indexOf("const lateBlock = regenerationBlockReason");
const auditInsert = action.indexOf('.from("agent_runs")');
const deleteQuestions = action.indexOf('.from("questions").delete()');
const conditionalUpdate = action.indexOf('.eq("status", "draft")');

check(earlyGuard > 0, "the pre-generation guard must exist");
check(generateCall > 0 && earlyGuard < generateCall, "the guard must run before the AI generator call");
check(auditInsert > 0 && earlyGuard < auditInsert, "the guard must run before the success audit insert");
check(lateGuard > generateCall, "the post-generation guard must exist");
check(deleteQuestions > lateGuard, "destructive question replacement must happen only after both guards");
check(conditionalUpdate > 0, "the existing-assessment update must be conditional on status='draft'");
check(
  /\.eq\("status", "draft"\)[\s\S]*?\.maybeSingle\(\)/.test(action.slice(conditionalUpdate - 500, conditionalUpdate + 800)),
  "the conditional update must select/reject a row changed by an approval race",
);
check(action.includes("Nothing was replaced"), "blocked paths must state that existing data was preserved");
check(action.includes("countAssessmentSubmissions(supabase, assessment.id)"), "a final submission check must precede replacement");

// Blocked decisions must be returned before any destructive call in the guard path.
const preGuard = action.slice(0, earlyGuard);
check(!/\.insert\(|\.delete\(|\.upsert\(/.test(preGuard), "no mutation may occur before the pre-generation guard");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log("PASSED: regeneration protection (status/submission matrix, fail-closed verification, action ordering, draft-only update)");
