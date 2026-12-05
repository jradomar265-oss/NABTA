// Offline: the limits shown in the app must equal the limits the database enforces.
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/202611010054_phase11_approved_plans.sql");
const app = read("src/lib/plans.ts");

// Prices in USD, approved by the owner on 2026-12-05 (Paddle does not bill in AED).
const APPROVED = { core: [99, 990, 10, 5, 20, 8], growth: [229, 2290, 30, 15, 25, 8], scale: [499, 4990, 60, 30, 30, 10] };
let failed = 0;
for (const [plan, expected] of Object.entries(APPROVED)) {
  const database = sql.match(new RegExp(`\\('${plan}', (\\d+), (\\d+), (\\d+), (\\d+),`))?.slice(1).map(Number) ?? [];
  const block = app.slice(app.indexOf(`id: "${plan}"`));
  const shown = ["monthly", "annual", "teachers", "classes", "studentsPerClass", "teachersPerClass"]
    .map((key) => Number(block.match(new RegExp(`${key}: (\\d+)`))?.[1]));
  const ok = String(shown) === String(expected) && String(database) === String(expected.slice(2)) && shown[1] === shown[0] * 10;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${plan}: app ${shown}, database ${database}`);
}
process.exit(failed ? 1 : 0);