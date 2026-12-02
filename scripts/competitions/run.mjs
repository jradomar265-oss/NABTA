/**
 * NABTA Phase 7 — competition regression runner.
 *
 *   npm run check:competitions
 *
 * The three SQL harnesses are transactional (ROLLBACK at the end) and must run
 * against the local Supabase database. Assertion failures are collected inside
 * SQL rather than raised, so this runner also verifies the PASS/FAIL summary and
 * returns a non-zero exit code if any assertion failed.
 *
 * Environment overrides:
 *   SUPABASE_DB_CONTAINER  default: supabase_db_Ai_Teacher_Agent
 *   SUPABASE_DB_USER       default: postgres
 *   SUPABASE_DB_NAME       default: postgres
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const container = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_Ai_Teacher_Agent";
const user = process.env.SUPABASE_DB_USER ?? "postgres";
const database = process.env.SUPABASE_DB_NAME ?? "postgres";
const files = ["verify_016.sql", "verify_017.sql", "verify_018.sql"];
const failures = [];

function fail(message) {
  failures.push(message);
  console.error(`FAIL ${message}`);
}

function parseSummary(output) {
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes("===SUMMARY==="));
  if (start === -1) return null;
  for (const line of lines.slice(start + 1, start + 8)) {
    const match = /^\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*$/.exec(line);
    if (match) {
      return { total: Number(match[1]), passed: Number(match[2]), failed: Number(match[3]) };
    }
  }
  return null;
}

for (const file of files) {
  const path = `scripts/competitions/${file}`;
  if (!existsSync(path)) {
    fail(`${file}: missing`);
    continue;
  }

  const result = spawnSync(
    "docker",
    ["exec", "-i", container, "psql", "-U", user, "-d", database, "-v", "ON_ERROR_STOP=1"],
    { input: readFileSync(path, "utf8"), encoding: "utf8", maxBuffer: 20 * 1024 * 1024 },
  );

  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.error) {
    fail(`${file}: ${result.error.message}`);
    continue;
  }
  if (result.status !== 0) {
    console.error(output.trim().split(/\r?\n/).slice(-12).join("\n"));
    fail(`${file}: psql exited ${result.status}`);
    continue;
  }

  const summary = parseSummary(output);
  if (!summary) {
    console.error(output.trim().split(/\r?\n/).slice(-12).join("\n"));
    fail(`${file}: could not read PASS/FAIL summary`);
    continue;
  }
  if (summary.failed !== 0) {
    console.error(output.trim().split(/\r?\n/).slice(-30).join("\n"));
    fail(`${file}: ${summary.failed} failed, ${summary.passed}/${summary.total} passed`);
    continue;
  }

  console.log(`PASS ${file}: ${summary.passed}/${summary.total} passed`);
}

if (failures.length > 0) {
  console.error(`\nCompetition regression failed (${failures.length} suite(s)).`);
  process.exitCode = 1;
} else {
  console.log("\nCompetition regression passed: 3 suites, all assertions green.");
}
