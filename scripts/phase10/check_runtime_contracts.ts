import assert from "node:assert/strict";
import fs from "node:fs";

const runtime = fs.readFileSync("src/lib/agent/runtime.ts", "utf8");
const sdk = fs.readFileSync("src/lib/agent/sdk-runtime.ts", "utf8");
const lifecycle = fs.readFileSync("src/lib/agent/budget-lifecycle.ts", "utf8");
const rpc = fs.readFileSync("src/lib/agent/budget-rpc.ts", "utf8");

assert.match(runtime, /executeBudgetedProvider/);
assert.match(sdk, /executeBudgetedProvider/);
assert.equal(runtime.includes('from("main_agent_usage")'), false);
assert.equal(runtime.includes('from("main_agent_budget")'), false);
assert.equal(sdk.includes('from("main_agent_usage")'), false);
assert.equal(sdk.includes("recordUsage"), false);
assert.equal(sdk.includes("readSpentUsd"), false);
assert.match(lifecycle, /claimDispatch/);
assert.match(lifecycle, /settleSuccess/);
assert.match(lifecycle, /settleAmbiguous/);
assert.match(rpc, /getSupabaseServerConfig/);
assert.equal(rpc.includes("NEXT_PUBLIC_SUPABASE_SERVICE"), false);
console.log("RUNTIME_SHARED_LIFECYCLE_CONTRACT=PASS");
console.log("RUNTIME_NO_DIRECT_BUDGET_WRITES=PASS");
console.log("RUNTIME_SERVICE_KEY_FAIL_CLOSED_CONTRACT=PASS");
console.log("RUNTIME_INTEGRATION_CONTRACTS=PASS");

