import assert from "node:assert/strict";

import {
  BudgetService,
  type BudgetRpc,
  type BudgetRpcRow,
  type ClaimDispatchInput,
  type DispatchClaim,
  type ReserveRpcInput,
  type RunBudgetSnapshot,
  type RunBudgetTracker,
  type SettleRpcInput,
} from "../../src/lib/agent/budget-service";
import { executeBudgetedProvider } from "../../src/lib/agent/budget-lifecycle";

class Tracker implements RunBudgetTracker {
  private readonly state = new Map<string, RunBudgetSnapshot>();
  async read(runId: string) { return this.state.get(runId) ?? { settledUsd: 0, reservedUsd: 0 }; }
  async addReserved(runId: string, amount: number) {
    const current = await this.read(runId);
    this.state.set(runId, { ...current, reservedUsd: current.reservedUsd + amount });
  }
  async applySettlement(runId: string, settled: number, reserved: number) {
    const current = await this.read(runId);
    this.state.set(runId, { settledUsd: current.settledUsd + settled, reservedUsd: current.reservedUsd + reserved });
  }
}

class Rpc implements BudgetRpc {
  events: string[] = [];
  claimResult = true;
  settleResult = "settled";
  reserveError: Error | null = null;
  private sequence = 0;
  private tokens = new Map<string, string>();

  async reserve(input: ReserveRpcInput): Promise<BudgetRpcRow[]> {
    this.events.push("reserve");
    if (this.reserveError) throw this.reserveError;
    this.sequence += 1;
    return [{
      reservation_id: `res-${this.sequence}`,
      amount_usd: input.p_amount,
      status: "reserved",
      expires_at: "2026-12-01T23:00:00Z",
      overage_usd: 0,
      created: true,
    }];
  }
  async claimDispatch(input: ClaimDispatchInput): Promise<DispatchClaim> {
    this.events.push("claim");
    if (!this.claimResult) return { claimed: false, token: null };
    const token = `token-${input.p_reservation_id}`;
    this.tokens.set(input.p_reservation_id, token);
    return { claimed: true, token };
  }
  async settle(input: SettleRpcInput): Promise<string> {
    this.events.push("settle");
    if (this.tokens.get(input.p_reservation_id) !== input.p_claim_token) return "conflict_frozen";
    return this.settleResult;
  }
  async release(): Promise<string> {
    this.events.push("release");
    return "released";
  }
}

async function main() {
  {
    const rpc = new Rpc();
    const budget = new BudgetService(rpc, new Tracker());
    let providerCalls = 0;
    const value = await executeBudgetedProvider({
      budget,
      reservation: { attemptKey: "flow-run:0", runId: "flow-run", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 },
      provider: async () => { providerCalls += 1; return { value: "ok", usage: { inputTokens: 1, outputTokens: 1 } }; },
    });
    assert.equal(value, "ok");
    assert.deepEqual(rpc.events, ["reserve", "claim", "settle"]);
    assert.equal(providerCalls, 1);
    console.log("LIFECYCLE_RESERVE_CLAIM_PROVIDER_ORDER=PASS");
  }

  {
    const rpc = new Rpc();
    rpc.claimResult = false;
    const budget = new BudgetService(rpc, new Tracker());
    let providerCalls = 0;
    await assert.rejects(executeBudgetedProvider({
      budget,
      reservation: { attemptKey: "claim-fail:0", runId: "claim-fail", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 },
      provider: async () => { providerCalls += 1; return { value: "bad", usage: { inputTokens: 1, outputTokens: 1 } }; },
    }), /Dispatch claim was not granted/);
    assert.equal(providerCalls, 0);
    assert.deepEqual(rpc.events, ["reserve", "claim", "release"]);
    console.log("LIFECYCLE_FAILED_CLAIM_NO_PROVIDER=PASS");
  }

  {
    const rpc = new Rpc();
    const budget = new BudgetService(rpc, new Tracker());
    await assert.rejects(executeBudgetedProvider({
      budget,
      reservation: { attemptKey: "usage-missing:0", runId: "usage-missing", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 },
      provider: async () => ({ value: "ok", usage: null }),
    }), /usage is unavailable/);
    assert.ok(rpc.events.includes("settle"));
    console.log("LIFECYCLE_MISSING_USAGE_AMBIGUOUS=PASS");
  }

  {
    const rpc = new Rpc();
    rpc.settleResult = "duplicate";
    const budget = new BudgetService(rpc, new Tracker());
    const value = await executeBudgetedProvider({
      budget,
      reservation: { attemptKey: "duplicate:0", runId: "duplicate", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 },
      provider: async () => ({ value: "ok", usage: { inputTokens: 1, outputTokens: 1 } }),
    });
    assert.equal(value, "ok");
    assert.equal(rpc.events.filter((event) => event === "settle").length, 1);
    console.log("LIFECYCLE_DUPLICATE_SETTLEMENT_SAFE=PASS");
  }

  {
    const rpc = new Rpc();
    const budget = new BudgetService(rpc, new Tracker());
    let providerCalls = 0;
    await assert.rejects(executeBudgetedProvider({
      budget,
      reservation: { attemptKey: "ambiguous:0", runId: "ambiguous", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 },
      provider: async () => { providerCalls += 1; throw new Error("timeout"); },
    }), /ambiguous/);
    assert.equal(providerCalls, 1);
    assert.equal(rpc.events.includes("release"), false);
    console.log("LIFECYCLE_AMBIGUOUS_RETAINED=PASS");
  }

  console.log("BUDGET_LIFECYCLE_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });



