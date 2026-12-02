/**
 * Progression check — dependency-free.
 *
 *   npm run check:progression
 *
 * Exercises the PURE progression rules only. It never talks to Supabase or the
 * running app, so it proves the decisions, not the Next.js redirect.
 */

import {
  decideLessonAccess,
  resolveProgression,
} from "../../src/lib/world/progression.ts";

let pass = 0;
let fail = 0;

function check(id, assertion, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) pass++;
  else fail++;
  console.log(
    `${id.padEnd(6)} ${ok ? "PASS" : "FAIL"}  ${assertion}` +
      (ok ? "" : `\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`),
  );
}

/* A three-lesson ladder: done → current → future. */
const ladder = [
  { id: "a", completed: true, studied: true, hasPublishedAssessment: true },
  { id: "b", completed: false, studied: true, hasPublishedAssessment: true },
  { id: "c", completed: false, studied: false, hasPublishedAssessment: true },
];

const ladderStates = resolveProgression(ladder);

check("P-01", "Current lesson resolves as the actionable one", ladderStates.currentId, "b");
check("P-02", "Completed lesson keeps the completed state", ladderStates.statuses.get("a"), "completed");
check("P-03", "Studied current lesson is 'studied' (in progress)", ladderStates.statuses.get("b"), "studied");
check("P-04", "Lesson after the current one is locked", ladderStates.statuses.get("c"), "locked");

check(
  "P-05",
  "Current lesson is accessible",
  decideLessonAccess(ladder, "b"),
  { allowed: true },
);
check(
  "P-06",
  "Completed lesson stays accessible for review",
  decideLessonAccess(ladder, "a"),
  { allowed: true },
);
check(
  "P-07",
  "Locked lesson resolves to the current lesson as its redirect target",
  decideLessonAccess(ladder, "c"),
  { allowed: false, redirectTo: "b" },
);

/* Waiting: the current lesson has no published assessment. */
const waiting = [
  { id: "a", completed: true, studied: true, hasPublishedAssessment: true },
  { id: "b", completed: false, studied: true, hasPublishedAssessment: false },
  { id: "c", completed: false, studied: false, hasPublishedAssessment: false },
];
const waitingStates = resolveProgression(waiting);

check("P-08", "Waiting lesson has the waiting state", waitingStates.statuses.get("b"), "waiting");
check("P-09", "Waiting lesson is still accessible (to show the state)", decideLessonAccess(waiting, "b"), { allowed: true });
check("P-10", "Lessons after a waiting lesson stay locked", [waitingStates.statuses.get("c")], ["locked"]);

/* Multiple classrooms: the lane is global, not per classroom. */
const mixed = [
  { id: "a", completed: true, studied: true, hasPublishedAssessment: true },
  { id: "b", completed: false, studied: false, hasPublishedAssessment: true },
  { id: "c", completed: false, studied: false, hasPublishedAssessment: true },
  { id: "d", completed: false, studied: false, hasPublishedAssessment: true },
];
const mixedStates = resolveProgression(mixed);
const actionable = [...mixedStates.statuses.values()].filter(
  (state) => state === "available" || state === "studied" || state === "waiting",
);

check("P-11", "Exactly one actionable lesson exists (single lane)", actionable.length, 1);
check("P-12", "That lesson is the first without a submission", mixedStates.currentId, "b");
check("P-13", "Every later lesson is locked", [mixedStates.statuses.get("c"), mixedStates.statuses.get("d")], ["locked", "locked"]);

/* All complete. */
const done = [
  { id: "a", completed: true, studied: true, hasPublishedAssessment: true },
  { id: "b", completed: true, studied: true, hasPublishedAssessment: true },
];
const doneStates = resolveProgression(done);

check("P-14", "All-complete has no current lesson", doneStates.currentId, null);
check("P-15", "All-complete keeps every lesson completed", [doneStates.statuses.get("a"), doneStates.statuses.get("b")], ["completed", "completed"]);
check("P-16", "All-complete leaves completed lessons readable", decideLessonAccess(done, "a"), { allowed: true });

/* Empty path. */
const empty = resolveProgression([]);
check("P-17", "No assignments means no current lesson", empty.currentId, null);

console.log(`\nPROGRESSION  PASS ${pass}  FAIL ${fail}`);
if (fail > 0) process.exitCode = 1;
