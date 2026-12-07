/**
 * NABTA Phase 7 — genuine two-session concurrency verification.
 *
 * Each scenario uses two independent psql processes, each with its own backend
 * PID and transaction. Session A holds the relevant lock via the real RPC; the
 * harness observes Session B waiting in pg_stat_activity before releasing A.
 *
 *   node scripts/competitions/concurrency.mjs
 *
 * Fixtures are created by concurrency-fixture-setup.sql and removed by
 * concurrency-fixture-teardown.sql. No historical award or profile is used.
 */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_Ai_Teacher_Agent";
const DB_USER = process.env.SUPABASE_DB_USER ?? "postgres";
const DB_NAME = process.env.SUPABASE_DB_NAME ?? "postgres";
const TEACHER = "7e000000-0000-4000-8000-000000000001";
const STUDENT_1 = "f7100000-0000-4000-8000-000000000001";
const CLASSROOM = "f7000000-0000-4000-8000-000000000001";
// Student 1 already submitted challenges 1 and 2 (fixture), and a student submits an activity
// once (migration 068), so the submission racing the settlement goes to challenge 3.
const ASSESSMENT_3 = "f7300000-0000-4000-8000-000000000003";
const QUESTION_3 = "f7400000-0000-4000-8000-000000000003";
const RESULTS = [];
const EVIDENCE = [];

function psqlArgs(extra = []) {
  return ["exec", "-i", CONTAINER, "psql", "-U", DB_USER, "-d", DB_NAME, "-t", "-A", "-v", "ON_ERROR_STOP=1", ...extra];
}

function runSql(sql, appName = "nabta_concurrency_setup") {
  return spawnSync("docker", psqlArgs(), {
    input: sql,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, PGAPPNAME: appName },
  });
}

function query(sql) {
  const result = runSql(sql, "nabta_concurrency_query");
  if (result.status !== 0) throw new Error(`query failed: ${result.stderr}`);
  return (result.stdout ?? "").trim();
}

function queryJson(sql) {
  const raw = query(sql);
  return raw ? JSON.parse(raw) : null;
}

function setup() {
  const teardown = readFileSync("scripts/competitions/concurrency-fixture-teardown.sql", "utf8");
  runSql(teardown, "nabta_concurrency_teardown");
  const setupSql = readFileSync("scripts/competitions/concurrency-fixture-setup.sql", "utf8");
  const result = runSql(setupSql, "nabta_concurrency_setup");
  if (result.status !== 0) throw new Error(`fixture setup failed: ${result.stderr}`);
}

function teardown() {
  const sql = readFileSync("scripts/competitions/concurrency-fixture-teardown.sql", "utf8");
  const result = runSql(sql, "nabta_concurrency_teardown");
  if (result.status !== 0) throw new Error(`fixture teardown failed: ${result.stderr}`);
}

function competitionId(title) {
  const raw = query(`select id from public.competitions where title='${title.replace(/'/g, "''")}' limit 1;`);
  if (!raw) throw new Error(`missing competition ${title}`);
  return raw.split(/\s+/)[0];
}

function awardId(competitionId, kind = "xp_participation") {
  const raw = query(`select id from public.competition_awards where competition_id='${competitionId}' and kind='${kind}' and voided_at is null order by id limit 1;`);
  if (!raw) throw new Error(`missing award for ${competitionId}`);
  return raw.split(/\s+/)[0];
}

function claimsSession(roleClaims, body) {
  return `begin;
set local statement_timeout='15s';
set local lock_timeout='15s';
set local role authenticated;
set local request.jwt.claims='${JSON.stringify(roleClaims)}';
${body}
commit;`;
}

function spawnSession(name, sql) {
  const child = spawn("docker", psqlArgs(), {
    env: { ...process.env, PGAPPNAME: name },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  child.stdin.end(`set application_name='${name}';\n${sql}`);
  const started = Date.now();
  return {
    name,
    child,
    get stdout() { return stdout; },
    get stderr() { return stderr; },
    get durationMs() { return Date.now() - started; },
  };
}

function waitFor(predicate, timeoutMs, label) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        if (await predicate()) { resolve(true); return; }
      } catch (error) {
        reject(error); return;
      }
      if (Date.now() - started > timeoutMs) { reject(new Error(`timeout: ${label}`)); return; }
      setTimeout(tick, 100);
    };
    tick();
  });
}

function finish(session, timeoutMs = 20000) {
  return new Promise((resolve) => {
    if (session.child.exitCode !== null) { resolve(session); return; }
    const timer = setTimeout(() => { try { session.child.kill(); } catch {} }, timeoutMs);
    session.child.on("close", () => { clearTimeout(timer); resolve(session); });
  });
}

function backendPid(name) {
  return query(`select pid from pg_stat_activity where application_name='${name}' and pid <> pg_backend_pid() order by backend_start desc limit 1;`).split(/\s+/)[0] || null;
}

async function overlapWait(name, label) {
  return waitFor(async () => {
    const waiting = query(`select count(*) from pg_stat_activity where application_name='${name}' and wait_event_type='Lock' and pid <> pg_backend_pid();`);
    return Number(waiting) > 0;
  }, 8000, label);
}

async function runScenario(id, setupFn) {
  // each scenario gets a fresh isolated fixture
  setup();
  try {
    const evidence = await setupFn();
    const final = queryJson(`
      select json_build_object(
        'profiles', (select json_agg(json_build_object('id',id,'xp',xp,'level',level) order by id) from public.profiles where id in ('${STUDENT_1}','f7100000-0000-4000-8000-000000000002')),
        'credits', (select count(*) from public.xp_transactions where student_id in ('${STUDENT_1}','f7100000-0000-4000-8000-000000000002') and entry_type='credit'),
        'debits', (select count(*) from public.xp_transactions where student_id in ('${STUDENT_1}','f7100000-0000-4000-8000-000000000002') and entry_type='debit'),
        'competition_credits', (select count(*) from public.xp_transactions where competition_award_id is not null and entry_type='credit'),
        'competition_debits', (select count(*) from public.xp_transactions where competition_award_id is not null and entry_type='debit'),
        'ledger_net', (select coalesce(sum(case when entry_type='credit' then amount else -amount end),0) from public.xp_transactions where student_id='${STUDENT_1}')
      );
    `);
    const ok = final.profiles.every((profile) => {
      const net = Number(query(`select coalesce(sum(case when entry_type='credit' then amount else -amount end),0) from public.xp_transactions where student_id='${profile.id}';`));
      return Number(profile.xp) === net && Number(profile.level) === Number(query(`select public.level_for_xp(${profile.xp});`));
    });
    const record = { id, status: ok ? "PASS" : "FAIL", evidence, final };
    RESULTS.push(record);
    EVIDENCE.push(`\n### Scenario ${id}\n${JSON.stringify(record, null, 2)}`);
    console.log(`${record.status} ${id}`);
  } catch (error) {
    RESULTS.push({ id, status: "FAIL", error: error.message });
    EVIDENCE.push(`\n### Scenario ${id}\nFAIL: ${error.message}`);
    console.error(`FAIL ${id}: ${error.message}`);
  } finally {
    try { teardown(); } catch (error) { console.error(`TEARDOWN FAILED: ${error.message}`); }
  }
}

async function main() {
  await runScenario("A settlement vs submit_challenge", async () => {
    const comp = competitionId("Concurrency Competition 1");
    const a = spawnSession("nabta_conc_A", claimsSession(
      { sub: TEACHER, role: "authenticated" },
      `select public.settle_competition_awards('${comp}'); select pg_sleep(2);`,
    ));
    await waitFor(() => {
      const row = query(`select count(*) from pg_stat_activity where application_name='nabta_conc_A' and query like '%pg_sleep%' and pid<>pg_backend_pid();`);
      return Number(row) > 0;
    }, 10000, "A settlement lock");
    const b = spawnSession("nabta_conc_B", claimsSession(
      { sub: STUDENT_1, role: "authenticated" },
      `select public.submit_challenge('${ASSESSMENT_3}','{"${QUESTION_3}":0}'::jsonb);`,
    ));
    const bWaited = await overlapWait("nabta_conc_B", "B waiting on profile");
    const pids = { a: backendPid("nabta_conc_A"), b: backendPid("nabta_conc_B") };
    await finish(a); await finish(b);
    return { pids, bWaited, aExit: a.child.exitCode, bExit: b.child.exitCode, aError: a.stderr.trim(), bError: b.stderr.trim() };
  });

  await runScenario("B settlement vs settlement", async () => {
    const comp = competitionId("Concurrency Competition 1");
    const a = spawnSession("nabta_conc_A", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${comp}'); select pg_sleep(2);`));
    await waitFor(() => Number(query(`select count(*) from pg_stat_activity where application_name='nabta_conc_A' and query like '%pg_sleep%' and pid<>pg_backend_pid();`)) > 0, 10000, "A lock");
    const b = spawnSession("nabta_conc_B", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${comp}');`));
    const bWaited = await overlapWait("nabta_conc_B", "B waiting on competition");
    const pids = { a: backendPid("nabta_conc_A"), b: backendPid("nabta_conc_B") };
    await finish(a); await finish(b);
    return { pids, bWaited, aExit: a.child.exitCode, bExit: b.child.exitCode, aOut: a.stdout.trim(), bOut: b.stdout.trim() };
  });

  await runScenario("C1 settlement then void", async () => {
    const comp = competitionId("Concurrency Competition 1");
    const aid = awardId(comp);
    const a = spawnSession("nabta_conc_A", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${comp}'); select pg_sleep(2);`));
    await waitFor(() => Number(query(`select count(*) from pg_stat_activity where application_name='nabta_conc_A' and query like '%pg_sleep%' and pid<>pg_backend_pid();`)) > 0, 10000, "A lock");
    const b = spawnSession("nabta_conc_B", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.void_competition_award('${aid}','Concurrency reversal');`));
    const bWaited = await overlapWait("nabta_conc_B", "B waiting on competition");
    const pids = { a: backendPid("nabta_conc_A"), b: backendPid("nabta_conc_B") };
    await finish(a); await finish(b);
    return { pids, bWaited, aExit: a.child.exitCode, bExit: b.child.exitCode, bError: b.stderr.trim() };
  });

  await runScenario("C2 void then settlement", async () => {
    const comp = competitionId("Concurrency Competition 1");
    const aid = awardId(comp);
    const a = spawnSession("nabta_conc_A", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.void_competition_award('${aid}','Concurrency reversal'); select pg_sleep(2);`));
    await waitFor(() => Number(query(`select count(*) from pg_stat_activity where application_name='nabta_conc_A' and query like '%pg_sleep%' and pid<>pg_backend_pid();`)) > 0, 10000, "A lock");
    const b = spawnSession("nabta_conc_B", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${comp}');`));
    const bWaited = await overlapWait("nabta_conc_B", "B waiting on competition");
    const pids = { a: backendPid("nabta_conc_A"), b: backendPid("nabta_conc_B") };
    await finish(a); await finish(b);
    return { pids, bWaited, aExit: a.child.exitCode, bExit: b.child.exitCode, bError: b.stderr.trim() };
  });

  await runScenario("D concurrent void", async () => {
    const comp = competitionId("Concurrency Competition 1");
    const aid = awardId(comp);
    // Settle first, then race two void calls for one settled award.
    const settle = runSql(claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${comp}');`), "nabta_conc_settle");
    if (settle.status !== 0) throw new Error(`pre-settlement failed: ${settle.stderr}`);
    const a = spawnSession("nabta_conc_A", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.void_competition_award('${aid}','Concurrency void A'); select pg_sleep(2);`));
    await waitFor(() => Number(query(`select count(*) from pg_stat_activity where application_name='nabta_conc_A' and query like '%pg_sleep%' and pid<>pg_backend_pid();`)) > 0, 10000, "A lock");
    const b = spawnSession("nabta_conc_B", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.void_competition_award('${aid}','Concurrency void B');`));
    const bWaited = await overlapWait("nabta_conc_B", "B waiting on award");
    const pids = { a: backendPid("nabta_conc_A"), b: backendPid("nabta_conc_B") };
    await finish(a); await finish(b);
    return { pids, bWaited, aExit: a.child.exitCode, bExit: b.child.exitCode, bStderr: b.stderr.trim(), secondExpectedFailure: /already voided|already reversed/i.test(b.stderr) };
  });

  await runScenario("E overlapping competitions", async () => {
    const c1 = competitionId("Concurrency Competition 1");
    const c2 = competitionId("Concurrency Competition 2");
    const a = spawnSession("nabta_conc_A", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${c1}'); select pg_sleep(2);`));
    await waitFor(() => Number(query(`select count(*) from pg_stat_activity where application_name='nabta_conc_A' and query like '%pg_sleep%' and pid<>pg_backend_pid();`)) > 0, 10000, "A lock");
    const b = spawnSession("nabta_conc_B", claimsSession({ sub: TEACHER, role: "authenticated" }, `select public.settle_competition_awards('${c2}');`));
    const bWaited = await overlapWait("nabta_conc_B", "B waiting on profile");
    const pids = { a: backendPid("nabta_conc_A"), b: backendPid("nabta_conc_B") };
    await finish(a); await finish(b);
    return { pids, bWaited, aExit: a.child.exitCode, bExit: b.child.exitCode, aError: a.stderr.trim(), bError: b.stderr.trim() };
  });

  const report = { generatedAt: new Date().toISOString(), results: RESULTS, evidence: EVIDENCE };
  writeFileSync("docs/competitions/concurrency-results.json", `${JSON.stringify(report, null, 2)}\n`);
  console.log("\nFINAL RESULTS");
  for (const result of RESULTS) console.log(`${result.status} ${result.id}`);
  if (RESULTS.some((result) => result.status !== "PASS")) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`HARNESS FAILED: ${error.message}`);
  try { teardown(); } catch {}
  process.exitCode = 1;
});
