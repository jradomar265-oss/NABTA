/**
 * NABTA UI guard — design-system V2.1.
 *
 *   node scripts/design/check_ui.mjs
 *
 * A GUARD, not a migration. It only reads `src/**\/*.{ts,tsx}` and fails when the
 * documented policy is exceeded. It never rewrites, formats or fixes anything, and it
 * has no dependencies.
 *
 * The policy lives in `docs/design-system.md`. Every allowance below is a decision
 * recorded there; a failure means either fix the code or register an exception and add
 * it to the allowlist in the same change.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/* ------------------------------------------------------------------ policy */

/** Closed phases and legacy surfaces: inline hex is grandfathered at these counts. */
const HEX_ALLOWLIST = {
  "src/features/teacher-studio/components/LessonObjectivesPanel.tsx": 45,
  "src/features/teacher-studio/components/AssessmentPanel.tsx": 34,
  "src/features/student-world/components/StudentWorld.tsx": 31,
  "src/features/teacher-studio/components/QuestionEditor.tsx": 21,
  "src/app/login/sign-in-form.tsx": 14,
  "src/features/student-world/components/Hud.tsx": 9,
  "src/features/learning-path/components/lesson-stem.tsx": 8,
  "src/app/login/page.tsx": 7,
  "src/features/student-world/systems/renderer.ts": 3,
};

/** Legacy arbitrary radii, grandfathered per file. No new values are permitted. */
const RADIUS_ALLOWLIST = {
  "src/components/shells/student-shell.tsx": ["26px", "18px"],
  "src/components/workspace-shell.tsx": ["26px", "18px"],
  "src/features/landing/components/closing-cta.tsx": ["2rem"],
  "src/features/landing/components/pillars.tsx": ["10px"],
};

/** Frozen arbitrary `text-[Npx]` debt. Counts may fall, never rise. */
const TEXT_SIZE_BASELINE = {
  "src/app/student/error.tsx": 1,
  "src/app/student/page.tsx": 23,
  "src/app/student/quest/[assignmentId]/page.tsx": 12,
  "src/app/teacher/analytics/error.tsx": 1,
  "src/app/teacher/analytics/page.tsx": 3,
  "src/app/teacher/classrooms/[classroomId]/page.tsx": 12,
  "src/app/teacher/error.tsx": 1,
  "src/app/teacher/page.tsx": 11,
  "src/components/shells/student-shell.tsx": 6,
  "src/components/ui/index.tsx": 3,
  "src/components/workspace-shell.tsx": 7,
  "src/features/landing/components/closing-cta.tsx": 5,
  "src/features/landing/components/hero.tsx": 7,
  "src/features/landing/components/how-it-works.tsx": 7,
  "src/features/landing/components/pillars.tsx": 2,
  "src/features/landing/components/site-footer.tsx": 8,
  "src/features/landing/components/site-header.tsx": 6,
  "src/features/landing/components/students-section.tsx": 5,
  "src/features/landing/components/teachers-section.tsx": 7,
  "src/features/learning-path/components/companion-jump.tsx": 1,
  "src/features/learning-path/components/lesson-stem.tsx": 12,
  "src/features/learning-path/components/lesson-text.tsx": 5,
  "src/features/student-world/components/Hud.tsx": 2,
  "src/features/teacher-analytics/components/dashboard.tsx": 43,
  "src/features/teacher-classroom/components/assigned-lessons.tsx": 6,
  "src/features/teacher-classroom/components/classroom-header.tsx": 5,
  "src/features/teacher-classroom/components/classroom-snapshot.tsx": 9,
  "src/features/teacher-classroom/components/copy-join-code.tsx": 1,
  "src/features/teacher-classroom/components/objective-evidence.tsx": 7,
  "src/features/teacher-studio/components/AssessmentPanel.tsx": 4,
  "src/features/teacher-studio/components/LessonObjectivesPanel.tsx": 4,
};

/** The only sizes the icon set allows (see icon.tsx). */
const ICON_SIZES = new Set([16, 20, 24, 28]);

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC = join(ROOT, "src");

/* ---------------------------------------------------------------- scanning */

function listSourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full.replace(/\\/g, "/"));
  }
  return out;
}

function relative(absolute) {
  return absolute.slice(ROOT.length).replace(/\\/g, "/");
}

const files = listSourceFiles(SRC).map((f) => ({ abs: f, rel: relative(f) }));

/* ------------------------------------------------------------------ checks */

let pass = 0;
const failures = [];

function report(id, title, problems) {
  console.log(`\n${id}  ${title}`);
  if (problems.length === 0) {
    pass += 1;
    console.log("  ✓ ok");
    return;
  }
  failures.push(...problems);
  for (const problem of problems) console.log(`  ✗ ${problem}`);
}

/* H — inline hex */
{
  const problems = [];
  let total = 0;
  for (const { abs, rel } of files) {
    const found = readFileSync(abs, "utf8").match(/#[0-9a-fA-F]{6}\b/g) ?? [];
    if (found.length === 0) continue;
    total += found.length;
    const allowed = HEX_ALLOWLIST[rel];
    if (allowed === undefined) {
      problems.push(
        `${rel}: ${found.length} inline hex value(s) in a file that is not allowlisted. ` +
          "Use a design token, or register an exception in docs/design-system.md and add it here.",
      );
    } else if (found.length > allowed) {
      problems.push(
        `${rel}: ${found.length} inline hex value(s), baseline is ${allowed}. ` +
          "Replace the new value with a token, or raise the baseline with a registered exception.",
      );
    }
  }
  report("H-01", `inline hex allowlist (${Object.keys(HEX_ALLOWLIST).length} files, ${total} occurrences)`, problems);
}


/* R — arbitrary radius */
{
  const problems = [];
  let seen = 0;
  for (const { abs, rel } of files) {
    const values = [...readFileSync(abs, "utf8").matchAll(/rounded-\[([^\]]+)\]/g)].map((m) => m[1]);
    if (values.length === 0) continue;
    seen += values.length;
    const allowed = RADIUS_ALLOWLIST[rel];
    if (!allowed) {
      problems.push(
        `${rel}: arbitrary radius ${values.join(", ")} in a file with no radius exception. ` +
          "Use rounded-sm/md/lg/xl, or register an exception.",
      );
      continue;
    }
    for (const value of new Set(values)) {
      if (!allowed.includes(value)) {
        problems.push(
          `${rel}: new arbitrary radius "${value}". Allowed here: ${allowed.join(", ")}.`,
        );
      }
    }
  }
  report("R-01", `arbitrary radius allowlist (${seen} legacy values)`, problems);
}

/* T — frozen arbitrary type sizes */
{
  const problems = [];
  let total = 0;
  const seenFiles = new Set();
  for (const { abs, rel } of files) {
    const count = (readFileSync(abs, "utf8").match(/text-\[[0-9.]+px\]/g) ?? []).length;
    if (count === 0) continue;
    seenFiles.add(rel);
    total += count;
    const baseline = TEXT_SIZE_BASELINE[rel];
    if (baseline === undefined) {
      problems.push(
        `${rel}: ${count} new arbitrary text-[Npx] size(s). ` +
          "Use t-display/t-page/t-section/t-body/t-meta/t-micro (or t-data for tables).",
      );
    } else if (count > baseline) {
      problems.push(
        `${rel}: ${count} arbitrary text size(s), baseline is ${baseline}. ` +
          "Use a typography utility, or document an exception before raising the baseline.",
      );
    }
  }
  report(
    "T-01",
    `frozen arbitrary type-size baseline (${total} occurrences across ${seenFiles.size} files)`,
    problems,
  );
}

/* I — icon sizes */
{
  const problems = [];
  let checked = 0;
  for (const { abs, rel } of files) {
    const source = readFileSync(abs, "utf8");
    for (const match of source.matchAll(/<Icon[^>]*?\bsize=\{([0-9]+)\}/g)) {
      checked += 1;
      if (!ICON_SIZES.has(Number(match[1]))) {
        problems.push(`${rel}: <Icon size={${match[1]}}>. Allowed: 16, 20, 24, 28.`);
      }
    }
  }
  report("I-01", `icon size allowlist (${checked} sized icons)`, problems);
}

/* ------------------------------------------------------------------ result */

console.log(`\nUI  PASS ${pass}  FAIL ${failures.length}`);
if (failures.length > 0) {
  console.log("\nFailures are guidance, not failures of the product: fix the code, or register the");
  console.log("exception in docs/design-system.md and update the allowlist in this file.");
  process.exitCode = 1;
}
