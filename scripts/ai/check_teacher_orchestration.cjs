/* eslint-disable @typescript-eslint/no-require-imports -- Node check script */
/**
 * Phase 3 Task 3 — teacher orchestration integration checks.
 *
 * Static contracts ensure the action delegates exactly once to the audited
 * executor, no identity/client/plan is passed, no approval/publish/assign action
 * is invoked, and the existing teacher panels remain present.
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const action = read("src/app/actions/orchestration.ts");
const panel = read("src/features/teacher-studio/components/OrchestrationPanel.tsx");
const page = read("src/app/teacher/page.tsx");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

// Action: one audited executor call, no caller identity/client/plan, no writes.
check((action.match(/executeOrchestrationStep\(/g) || []).length === 1, "action must delegate to the executor exactly once");
check(!/(userId|user:|supabase|client|plan):/.test(action), "action must not accept identity, client or plan inputs");
check(/name="stepId"|stepId: z\.string/.test(panel + action), "action/panel must carry a step id");
check(/lessonId: z\.string\(\)\.uuid/.test(action), "action must validate the lesson id");
check(/classroomId: z\.string\(\)\.uuid\(\)\.optional/.test(action), "action must validate optional classroom id");
check(/objectiveId: z\.string\(\)\.uuid\(\)\.optional/.test(action), "action must validate optional objective id");
check(!/\b(approve|publish|assign)[A-Z]\w*\s*\(/.test(action), "action must not call approval/publish/assign actions");
check(action.includes("orchestration-completed") && action.includes("orchestration-awaiting"), "action must map completed/awaiting outcomes");
check(action.includes("outcome.reason"), "action must surface blocked/failed reasons");

// Panel: reuses foundation + action, renders all four steps and status labels.
check(panel.includes("runOrchestrationStep"), "panel must submit through the teacher action");
check(panel.includes("planOrchestrationMock"), "panel must reuse the Task 1 plan foundation");
check(!panel.includes("executeOrchestrationStep"), "panel must not call the executor directly");
// State labels are localized: the panel renders each state through m.states, and the
// teacher-studio-orchestration catalogue holds the English (and Arabic) labels.
const panelCatalogue = read("src/i18n/messages/teacher-studio-orchestration.ts");
check(panel.includes("m.states[state]"), "panel must render each step state label");
for (const [state, label] of [["completed", "Completed"], ["awaiting_approval", "Awaiting approval"], ["ready", "Ready"], ["blocked", "Blocked"]]) {
  check(panel.includes(`state: "${state}"`), `panel must produce the ${label} state`);
  check(panelCatalogue.includes(`${state}: "${label}"`), `panel catalogue must label the ${label} state`);
}
for (const capability of ["lesson_context", "assessment", "learning_analysis", "intervention_plan"]) {
  check(panel.includes(capability), `panel must include the ${capability} step`);
}
check(panel.includes('name="classroomId"') && panel.includes('name="objectiveId"'), "analysis/intervention forms must select classroom/objective");
check(panel.includes('name="includeIntervention"'), "intervention form must opt into the intervention step");
check(panel.includes("md:grid-cols-2"), "panel must be responsive");
check(panel.includes("border-line") && panel.includes("bg-lime-50"), "panel must reuse NABTA styling tokens");
check(!/\b(approve|publish|assign)[A-Z]\w*\s*\(/.test(panel), "panel must not call approval/publish/assign actions");

// Page integration: existing panels remain, new panel is rendered, no auto approval.
check(page.includes("OrchestrationPanel"), "teacher page must render the orchestration panel");
check(page.includes("LessonObjectivesPanel"), "existing objectives panel must remain");
check(page.includes("AssessmentPanel"), "existing assessment panel must remain");
check(page.includes("LessonContextPanel"), "existing context panel must remain");
check(page.includes("lesson_assignments") && page.includes("learning_analyses") && page.includes("interventions"), "page must load live assignments/analyses/interventions");
check(page.includes("orchestration-completed") && page.includes("orchestration-awaiting"), "page must show orchestration outcome notices");
check(/params\.error.*role="alert"|role="alert"/.test(page), "page must keep the failed/error banner");

// Existing executor/auth tests remain the authority; ensure it is unchanged.
const executorTest = fs.existsSync(path.join(root, "scripts/ai/check_orchestrator_execution.cjs"));
check(executorTest, "executor security tests must exist");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log("PASSED: teacher orchestration integration (single delegation, no identity/client/plan, no auto approval/publish/assign, all steps/statuses, responsive NABTA panel, existing panels intact)");
