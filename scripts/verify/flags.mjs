// Individual plans, phase D: flags for the teacher (migration 064).
// Fresh in-memory database with the invented demo data.
import { as, freshDb } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";
import { approvedBank, buildPlans, flagStep, stepFor } from "./plan-fixture.mjs";

const db = await freshDb();
await seedDemo(db);
await approvedBank(db, "How plants make food");
await approvedBank(db, "Food chains and energy transfer", []);
await buildPlans(db);

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };
const call = async (who, sql, params = []) => as(db, P[who][0], sql, params, { commit: true });
const errorOf = (r) => String(r.error ?? "");
const stepRow = async (id) => (await db.query("select status, flagged_at, resolved_at, resolved_by, mastered_at from public.student_plan_steps where id=$1", [id])).rows[0];

// --- A step becomes a flag -------------------------------------------------------
const adam = await stepFor(db, "s4", "How plants make food");
const before = Date.now();
const last = await flagStep(db, "s4", adam);
let row = await stepRow(adam);
check("two missed checks flag Adam's step", last.status === "needs_teacher" && row.status === "needs_teacher", JSON.stringify(last).slice(0, 160));
check("the database dates the flag", row.flagged_at && Math.abs(new Date(row.flagged_at).getTime() - before) < 120000, String(row.flagged_at));
check("a client cannot set the flag time or status itself",
  Boolean((await call("s4", "update public.student_plan_steps set flagged_at=now() - interval '9 days' where id=$1", [adam])).error)
  || (await stepRow(adam)).flagged_at.getTime() === row.flagged_at.getTime());

// --- Who sees it ---------------------------------------------------------------------
const flagQuery = "select s.id from public.student_plan_steps s join public.student_plans p on p.id=s.plan_id where s.status='needs_teacher' and p.status='active'";
check("the class teacher sees the flag", (await call("teacher", flagQuery)).rows.some((r) => r.id === adam));
check("another class's teacher sees no flag", (await call("teacher2", flagQuery)).rows.length === 0);
check("another student sees no flag", (await call("s3", flagQuery)).rows.length === 0);

// --- Who may resolve it --------------------------------------------------------------
const adamTry = await call("s4", "select public.resolve_plan_step($1)", [adam]);
check("Adam cannot resolve his own flag", Boolean(adamTry.error), errorOf(adamTry));
const other = await call("teacher2", "select public.resolve_plan_step($1)", [adam]);
const nothing = await call("teacher2", "select public.resolve_plan_step($1)", ["e0000000-0000-4000-8000-00000000abcd"]);
check("another class's teacher cannot, and learns nothing (same reply as a step that does not exist)",
  Boolean(other.error) && errorOf(other).includes("not found") && errorOf(nothing).includes("not found"), `${errorOf(other)} / ${errorOf(nothing)}`);
check("anonymous cannot", Boolean((await as(db, null, "select public.resolve_plan_step($1)", [adam], { role: "anon" })).error));
check("the flag timer is not callable", Boolean((await call("teacher", "select public.plan_step_flag_time()")).error));
check("still flagged after the refusals", (await stepRow(adam)).status === "needs_teacher");

// --- The teacher resolves it ---------------------------------------------------------
const done = await call("teacher", "select public.resolve_plan_step($1) r", [adam]);
row = await stepRow(adam);
check("the class teacher marks it mastered", !done.error && row.status === "mastered" && row.mastered_at && row.resolved_at && row.resolved_by === P.teacher[0], errorOf(done) || JSON.stringify(row));
check("Adam's plan shows it mastered", (await call("s4", "select public.my_plan() v")).rows[0].v.find((x) => x.step_id === adam)?.status === "mastered");
check("the flag is gone from the teacher's list", !(await call("teacher", flagQuery)).rows.some((r) => r.id === adam));
const again = await call("teacher", "select public.resolve_plan_step($1)", [adam]);
check("a step that is not waiting cannot be resolved", errorOf(again).includes("not waiting"), errorOf(again));

// --- Resolving starts the next waiting objective ------------------------------------
const yFood = await stepFor(db, "s2", "How plants make food");
const yChains = await stepFor(db, "s2", "Food chains and energy transfer");
await db.query("update public.student_plan_steps set status='queued' where id=$1", [yChains]); // as if 3 were in hand
await flagStep(db, "s2", yFood);
check("while flagged, the waiting objective stays waiting", (await stepRow(yChains)).status === "queued");
const next = await call("teacher", "select public.resolve_plan_step($1) r", [yFood]);
check("resolving says the next objective started", next.rows?.[0]?.r?.next_step_started === true, JSON.stringify(next.rows?.[0]));
check("and Yousef's next objective is now active", (await stepRow(yChains)).status === "active");

// --- A new flag after a resolve gets a new time -----------------------------------------
await flagStep(db, "s2", yChains);
row = await stepRow(yChains);
check("a later flag is dated and not marked resolved", row.status === "needs_teacher" && row.flagged_at && !row.resolved_at && !row.resolved_by);

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
