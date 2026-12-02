/* eslint-disable @typescript-eslint/no-require-imports -- compiled CommonJS check */
const {
  recommendationPresentation,
  activityKindLabel,
} = require("../../.check-build/learning/recommendation-view.js");

let checks = 0;
const failures = [];
function check(ok, message) {
  checks += 1;
  if (!ok) failures.push(message);
}

const active = recommendationPresentation("active");
const shown = recommendationPresentation("shown");
const started = recommendationPresentation("started");
const completed = recommendationPresentation("completed");

check(active.canStart && active.ctaLabel === "Try this activity", "active recommendation offers a start action");
check(shown.canStart && shown.ctaLabel === "Start practice", "shown recommendation offers a start action");
check(started.canStart && started.ctaLabel === "Continue practice", "started recommendation offers continuation");
check(completed.isComplete && completed.canStart === false && completed.ctaLabel === null, "completed recommendation has no start action");
check(active.statusLabel === "Suggested for you" && started.statusLabel === "In progress", "status labels are supportive and explicit");
check(activityKindLabel("practice") === "Targeted practice" && activityKindLabel("challenge") === "Lesson challenge", "activity kinds are labelled clearly");
check(activityKindLabel(null) === "Learning activity", "missing activity kind has a safe fallback");

const allCopy = [active, shown, started, completed]
  .flatMap((item) => [item.eyebrow, item.statusLabel, item.description, item.ctaLabel ?? ""])
  .join(" ")
  .toLowerCase();
for (const forbidden of ["behind", "weak", "failure", "bad student", "guarantee", "will improve your grade"]) {
  check(!allCopy.includes(forbidden), `copy avoids forbidden phrase: ${forbidden}`);
}
check([active, shown, started, completed].every((item) => item.description.length > 10), "every state has a meaningful description");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log(`PASSED: ${checks} recommendation presentation checks (states, copy, activity labels)`);
