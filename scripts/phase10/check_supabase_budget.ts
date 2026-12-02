import assert from "node:assert/strict";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerConfig } from "../../src/lib/supabase/env";

function loadEnv() {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    const name = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim().replace(/^"|"$/g, "");
    if (!(name in process.env)) process.env[name] = value;
  }
}

async function main() {
  loadEnv();
  const config = getSupabaseServerConfig();
  const url = config.url;
  const key = config.serviceRoleKey;
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const teacherId = "cdc6ac54-a1aa-42d7-aa8e-e0c90b6c1527";
  const { data: budget, error: budgetError } = await supabase
    .from("main_agent_budget")
    .select("spent_usd,reserved_usd")
    .eq("id", true)
    .single();
  assert.equal(budgetError, null);
  assert.ok(budget);
  console.log("SUPABASE_SECRET_CLIENT=PASS");

  const { data: run, error: runError } = await supabase
    .from("main_agent_runs")
    .insert({
      teacher_id: teacherId,
      goal: "Phase 10 budget integration verification",
      status: "running",
      provider: "openai",
      model: "gpt-4o-mini",
    })
    .select("id")
    .single();
  assert.equal(runError, null);
  assert.ok(run);

  try {
    const attemptKey = `budget-verify-${Date.now()}`;
    const { data: reserved, error: reserveError } = await supabase.rpc("main_agent_reserve_budget", {
      p_attempt_key: attemptKey,
      p_run_id: run.id,
      p_teacher_id: teacherId,
      p_model: "gpt-4o-mini",
      p_amount: 0.01,
      p_ttl_seconds: 300,
    });
    assert.equal(reserveError, null);
    assert.ok(Array.isArray(reserved) && reserved[0]?.created === true);
    console.log("SUPABASE_RESERVE_RPC=PASS");

    const { data: released, error: releaseError } = await supabase.rpc("main_agent_release_budget", {
      p_reservation_id: reserved[0].reservation_id,
      p_teacher_id: teacherId,
      p_run_id: run.id,
    });
    assert.equal(releaseError, null);
    assert.equal(released, "released");
    console.log("SUPABASE_RELEASE_RPC=PASS");

    const { data: claimedReservation, error: claimReserveError } = await supabase.rpc("main_agent_reserve_budget", {
      p_attempt_key: attemptKey + "-claim",
      p_run_id: run.id,
      p_teacher_id: teacherId,
      p_model: "gpt-4o-mini",
      p_amount: 0.01,
      p_ttl_seconds: 300,
    });
    assert.equal(claimReserveError, null);
    const claimId = claimedReservation[0].reservation_id;

    const { data: claim, error: claimError } = await supabase.rpc("main_agent_claim_dispatch", {
      p_reservation_id: claimId,
      p_teacher_id: teacherId,
      p_run_id: run.id,
    });
    assert.equal(claimError, null);
    assert.equal(claim[0].claimed, true);
    assert.ok(claim[0].claim_token);
    console.log("SUPABASE_CLAIM_RPC=PASS");

    const { data: duplicateClaim } = await supabase.rpc("main_agent_claim_dispatch", {
      p_reservation_id: claimId,
      p_teacher_id: teacherId,
      p_run_id: run.id,
    });
    assert.equal(duplicateClaim[0].claimed, false);

    const { error: wrongTokenError } = await supabase.rpc("main_agent_settle_budget", {
      p_reservation_id: claimId,
      p_teacher_id: teacherId,
      p_claim_token: "00000000-0000-4000-8000-000000000000",
      p_outcome: "succeeded",
      p_actual_cost: 0.000001,
      p_input_tokens: 1,
      p_output_tokens: 1,
    });
    assert.ok(wrongTokenError);

    const { data: ambiguous, error: ambiguousError } = await supabase.rpc("main_agent_settle_budget", {
      p_reservation_id: claimId,
      p_teacher_id: teacherId,
      p_claim_token: claim[0].claim_token,
      p_outcome: "ambiguous",
      p_actual_cost: 0,
      p_input_tokens: 0,
      p_output_tokens: 0,
    });
    assert.equal(ambiguousError, null);
    assert.equal(ambiguous, "ambiguous");
    console.log("SUPABASE_TOKEN_AND_AMBIGUOUS_RPC=PASS");
  } finally {
    const { data: reservations } = await supabase.from("main_agent_budget_reservations").select("id").eq("run_id", run.id);
    for (const reservation of reservations ?? []) {
      await supabase.from("main_agent_dispatch_claims").delete().eq("reservation_id", reservation.id);
    }
    await supabase.from("main_agent_usage").delete().eq("run_id", run.id);
    await supabase.from("main_agent_budget_reservations").delete().eq("run_id", run.id);
    await supabase.from("main_agent_runs").delete().eq("id", run.id);
    await supabase.from("main_agent_budget").update({
      spent_usd: budget.spent_usd,
      reserved_usd: budget.reserved_usd,
    }).eq("id", true);
  }

  const { data: after } = await supabase
    .from("main_agent_budget")
    .select("spent_usd,reserved_usd")
    .eq("id", true)
    .single();
  assert.equal(Number(after?.reserved_usd ?? 0), Number(budget.reserved_usd ?? 0));
  console.log("SUPABASE_BUDGET_CLEANUP=PASS");
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "integration failed"); process.exit(1); });



