import assert from "node:assert/strict";

import {
  attemptKey,
  BudgetConflictError,
  BudgetService,
  BudgetServiceError,
  classifyProviderError,
  estimateRequestCost,
  normalizeUsd,
  type BudgetRpc,
  type BudgetRpcRow,
  type ClaimDispatchInput,
  type ReserveRpcInput,
  type RunBudgetSnapshot,
  type RunBudgetTracker,
  type SettleRpcInput,
} from "../../src/lib/agent/budget-service";

class MemoryTracker implements RunBudgetTracker {
  private readonly state = new Map<string, RunBudgetSnapshot>();

  async read(runId: string) {
    return this.state.get(runId) ?? { settledUsd: 0, reservedUsd: 0 };
  }
  async addReserved(runId: string, amountUsd: number) {
    const current = await this.read(runId);
    this.state.set(runId, { ...current, reservedUsd: current.reservedUsd + amountUsd });
  }
  async applySettlement(runId: string, settledDeltaUsd: number, reservedDeltaUsd: number) {
    const current = await this.read(runId);
    this.state.set(runId, {
      settledUsd: current.settledUsd + settledDeltaUsd,
      reservedUsd: current.reservedUsd + reservedDeltaUsd,
    });
  }
}

class FakeRpc implements BudgetRpc {
  reserveCalls: ReserveRpcInput[] = [];
  settleCalls: SettleRpcInput[] = [];
  reserveError: Error | null = null;
  claimError: Error | null = null;
  claimMalformed = false;
  claimResult = true;
  claimCalls: ClaimDispatchInput[] = [];
  claimedIds = new Set<string>();
  tokens = new Map<string, string>();
  settleResult = "settled";
  releaseResult = "released";
  constructor(private readonly rows: BudgetRpcRow[] = []) {}
  async reserve(input: ReserveRpcInput) {
    this.reserveCalls.push(input);
    if (this.reserveError) throw this.reserveError;
    return this.rows.length ? this.rows : [{
      reservation_id: `res-${this.reserveCalls.length}`,
      amount_usd: input.p_amount,
      status: "reserved",
      expires_at: "2026-12-01T02:00:00Z",
      overage_usd: 0,
      created: true,
    }];
  }
  async claimDispatch(input: ClaimDispatchInput) {
    this.claimCalls.push(input);
    if (this.claimError) throw this.claimError;
    if (this.claimMalformed) return null as never;
    if (input.p_teacher_id !== "teacher-1" || input.p_run_id !== "run-1") {
      return { claimed: false, token: null };
    }
    if (!this.claimResult || this.claimedIds.has(input.p_reservation_id)) {
      return { claimed: false, token: null };
    }
    const token = `token-${input.p_reservation_id}`;
    this.claimedIds.add(input.p_reservation_id);
    this.tokens.set(input.p_reservation_id, token);
    return { claimed: true, token };
  }
  async settle(input: SettleRpcInput) {
    this.settleCalls.push(input);
    if (this.tokens.get(input.p_reservation_id) !== input.p_claim_token) return "conflict_frozen";
    return this.settleResult;
  }
  async release(input: { p_reservation_id: string }) {
    this.settleCalls.push(input as never);
    if (this.claimedIds.has(input.p_reservation_id)) return "conflict";
    return this.releaseResult;
  }
}

function service(rpc: FakeRpc, tracker: MemoryTracker) {
  return new BudgetService(rpc, tracker);
}

async function claim(svc: BudgetService, reservation: Parameters<BudgetService["claimDispatch"]>[0]) {
  const result = await svc.claimDispatch(reservation);
  assert.equal(result.claimed, true);
  if (!result.claimed || !result.token) throw new Error("expected successful claim");
  return result.token;
}

async function main() {
  assert.equal(attemptKey("run-0001", 2), "run-0001:2");
  assert.throws(() => normalizeUsd(0.0000001));
  assert.ok(estimateRequestCost({ inputChars: 400 }) > 0);
  assert.equal(classifyProviderError({ name: "AbortError" }), "ambiguous");
  assert.equal(classifyProviderError({ status: 503 }), "ambiguous");
  assert.equal(classifyProviderError({ status: 401 }), "failed");

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    const result = await service(rpc, tracker).reserve({
      attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01,
    });
    assert.equal(result.reserved, true);
    assert.equal(rpc.reserveCalls.length, 1);
    assert.equal((await tracker.read("run-1")).reservedUsd, 0.01);
    assert.equal(rpc.claimCalls.length, 0);
    console.log("BUDGET_RESERVATION_SUCCESS=PASS");
    console.log("BUDGET_RESERVE_NOT_AUTHORIZATION=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reservation");
    const token = await claim(svc, r.reservation);
    assert.equal(typeof token, "string");
    const duplicateClaim = await svc.claimDispatch(r.reservation);
    assert.equal(duplicateClaim.claimed, false);
    assert.equal(rpc.claimCalls.length, 1);
    console.log("BUDGET_CLAIM_SINGLE_WINNER=PASS");
    console.log("BUDGET_CLAIM_DUPLICATE_DENIED=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    const claims = await Promise.all([svc.claimDispatch(r.reservation), svc.claimDispatch(r.reservation)]);
    assert.equal(claims.filter((item) => item.claimed).length, 1);
    console.log("BUDGET_CLAIM_CONCURRENT_ONE_WINNER=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    const first = service(rpc, tracker);
    const r = await first.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    await claim(first, r.reservation);
    const restarted = service(rpc, tracker);
    const restartClaim = await restarted.claimDispatch({ ...r.reservation, status: "reserved" });
    assert.equal(restartClaim.claimed, false);
    console.log("BUDGET_CLAIM_RESTART_DENIED=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    for (const status of ["settled", "ambiguous", "released", "expired", "dispatched"]) {
      const terminalClaim = await svc.claimDispatch({ ...r.reservation, status });
      assert.equal(terminalClaim.claimed, false, status);
    }
    assert.equal(rpc.claimCalls.length, 0);
    console.log("BUDGET_CLAIM_TERMINAL_STATES_DENIED=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    const wrongTeacher = await svc.claimDispatch({ ...r.reservation, teacherId: "other-teacher" });
    const wrongRun = await svc.claimDispatch({ ...r.reservation, runId: "other-run" });
    assert.equal(wrongTeacher.claimed, false);
    assert.equal(wrongRun.claimed, false);
    console.log("BUDGET_CLAIM_OWNERSHIP_DENIED=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.claimError = new Error("claim RPC unavailable");
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    await assert.rejects(svc.claimDispatch(r.reservation), /claim RPC unavailable/);
    console.log("BUDGET_CLAIM_RPC_FAILURE=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.reserveError = new Error("internal target exhausted");
    const tracker = new MemoryTracker();
    await assert.rejects(service(rpc, tracker).reserve({
      attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01,
    }));
    assert.equal((await tracker.read("run-1")).reservedUsd, 0);
    console.log("BUDGET_RESERVATION_REJECTION=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    const svc = service(rpc, tracker);
    const input = { attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 };
    assert.equal((await svc.reserve(input)).reserved, true);
    const duplicate = await svc.reserve(input);
    assert.equal(duplicate.reserved, false);
    assert.equal(duplicate.reason, "duplicate_attempt");
    assert.equal(rpc.reserveCalls.length, 1);
    console.log("BUDGET_DUPLICATE_ATTEMPT=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    await assert.rejects(
      svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.02 }),
      BudgetConflictError,
    );
    console.log("BUDGET_ATTEMPT_PARAMETER_CONFLICT=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    await tracker.applySettlement("run-1", 0.24, 0);
    await assert.rejects(service(rpc, tracker).reserve({
      attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.02,
    }), BudgetServiceError);
    assert.equal(rpc.reserveCalls.length, 0);
    console.log("BUDGET_PER_RUN_CEILING=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    rpc.reserveError = new Error("internal target exhausted");
    await assert.rejects(service(rpc, tracker).reserve({
      attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01,
    }), /internal target exhausted/);
    console.log("BUDGET_OPERATING_CEILING=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    rpc.reserveError = new Error("global hard cap exceeded");
    await assert.rejects(service(rpc, tracker).reserve({
      attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01,
    }), /global hard cap exceeded/);
    console.log("BUDGET_GLOBAL_GUARD=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    const svc = service(rpc, tracker);
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reserved reservation");
    const token = await claim(svc, r.reservation);
    const result = await svc.settleSuccess(r.reservation, token, { inputTokens: 10, outputTokens: 5, actualCostUsd: 0.001 });
    assert.equal(result.kind, "settled");
    const state = await tracker.read("run-1");
    assert.equal(state.settledUsd, 0.001);
    assert.equal(state.reservedUsd, 0);
    console.log("BUDGET_SETTLE_SUCCESS=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.settleResult = "released";
    const tracker = new MemoryTracker();
    const svc = service(rpc, tracker);
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reserved reservation");
    assert.equal((await svc.releaseBeforeDispatch(r.reservation)).kind, "released");
    assert.equal((await tracker.read("run-1")).reservedUsd, 0);
    console.log("BUDGET_SETTLE_FAILURE=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.settleResult = "ambiguous";
    const tracker = new MemoryTracker();
    const svc = service(rpc, tracker);
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reserved reservation");
    const token = await claim(svc, r.reservation);
    assert.equal((await svc.settleAmbiguous(r.reservation, token)).kind, "ambiguous");
    assert.equal((await tracker.read("run-1")).reservedUsd, 0.01);
    const retry = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(retry.reserved, false);
    console.log("BUDGET_AMBIGUOUS_RETAINED=PASS");
    console.log("BUDGET_NO_REAUTHORIZE_AFTER_AMBIGUOUS=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.settleResult = "duplicate";
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reserved reservation");
    const token = await claim(svc, r.reservation);
    assert.equal((await svc.settleSuccess(r.reservation, token, { inputTokens: 1, outputTokens: 1, actualCostUsd: 0.001 })).kind, "duplicate");
    console.log("BUDGET_DUPLICATE_SETTLEMENT=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.settleResult = "conflict_frozen";
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reserved reservation");
    const token = await claim(svc, r.reservation);
    await assert.rejects(
      svc.settleSuccess(r.reservation, token, { inputTokens: 1, outputTokens: 1, actualCostUsd: 0.001 }),
      BudgetConflictError,
    );
    console.log("BUDGET_CONFLICTING_SETTLEMENT=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.settleResult = "released";
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    assert.equal(r.reserved, true);
    if (!r.reserved) throw new Error("expected reserved reservation");
    const token = await claim(svc, r.reservation);
    await assert.rejects(
      svc.settleSuccess(r.reservation, token, { inputTokens: 1, outputTokens: 1, actualCostUsd: 0.001 }),
      /does not match/,
    );
    console.log("BUDGET_SETTLEMENT_RESULT_MISMATCH=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    await assert.rejects(
      svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.26 }),
      /cannot exceed/,
    );
    console.log("BUDGET_PER_REQUEST_CEILING=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.claimResult = false;
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    const result = await svc.claimDispatch(r.reservation);
    assert.equal(result.claimed, false);
    console.log("BUDGET_CLAIM_FROZEN_OR_DENIED=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    const token = await claim(svc, r.reservation);
    await assert.rejects(
      svc.settleSuccess(r.reservation, `${token}-wrong`, { inputTokens: 1, outputTokens: 1, actualCostUsd: 0.001 }),
      BudgetConflictError,
    );
    console.log("BUDGET_CLAIM_TOKEN_MISMATCH=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svcA = service(rpc, new MemoryTracker());
    const svcB = service(rpc, new MemoryTracker());
    const r = await svcA.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    await claim(svcA, r.reservation);
    await assert.rejects(
      svcB.releaseBeforeDispatch({ ...r.reservation, status: "reserved" }),
      BudgetServiceError,
    );
    console.log("BUDGET_LOSING_WORKER_CANNOT_RELEASE=PASS");
  }

  {
    const rpc = new FakeRpc();
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    await assert.rejects(
      svc.releaseBeforeDispatch({ ...r.reservation, status: "dispatched" }),
      /Pre-dispatch/,
    );
    console.log("BUDGET_PRE_DISPATCH_FAILURE_REQUIRES_RESERVED=PASS");
  }

  {
    const rpc = new FakeRpc([{
      reservation_id: "existing-reservation",
      amount_usd: 0.01,
      status: "reserved",
      expires_at: "2026-12-01T02:00:00Z",
      overage_usd: 0,
      created: false,
    }]);
    const tracker = new MemoryTracker();
    const result = await service(rpc, tracker).reserve({
      attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01,
    });
    assert.equal(result.reserved, true);
    assert.equal(result.created, false);
    assert.equal((await tracker.read("run-1")).reservedUsd, 0);
    console.log("BUDGET_REPLAY_DOES_NOT_DOUBLE_COUNT=PASS");
  }

  {
    const rpc = new FakeRpc();
    rpc.claimMalformed = true;
    const svc = service(rpc, new MemoryTracker());
    const r = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    if (!r.reserved) throw new Error("expected reservation");
    await assert.rejects(svc.claimDispatch(r.reservation), /Malformed dispatch-claim/);
    console.log("BUDGET_MALFORMED_CLAIM_FAILS_CLOSED=PASS");
  }

  {
    const rpc = new FakeRpc();
    const tracker = new MemoryTracker();
    const svc = service(rpc, tracker);
    const first = await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.13 });
    assert.equal(first.reserved, true);
    await assert.rejects(
      svc.reserve({ attemptKey: "run-0001:2", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.13 }),
      /Run budget ceiling exceeded/,
    );
    console.log("BUDGET_PER_RUN_CONCURRENT_CEILING=PASS");
  }

  {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => { calls += 1; throw new Error("network forbidden"); }) as typeof fetch;
    try {
      const rpc = new FakeRpc();
      const svc = service(rpc, new MemoryTracker());
      await svc.reserve({ attemptKey: "run-0001:1", runId: "run-1", teacherId: "teacher-1", model: "gpt-4o-mini", amountUsd: 0.01 });
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(calls, 0);
    console.log("BUDGET_ZERO_NETWORK=PASS");
  }

  console.log("BUDGET_SERVICE_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });







