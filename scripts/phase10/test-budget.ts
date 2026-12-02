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

class TestRpc implements BudgetRpc {
  private sequence = 0;
  private readonly tokens = new Map<string, string>();
  async reserve(input: ReserveRpcInput): Promise<BudgetRpcRow[]> {
    this.sequence += 1;
    return [{
      reservation_id: `test-reservation-${this.sequence}`,
      amount_usd: input.p_amount,
      status: "reserved",
      expires_at: "2026-12-01T23:00:00Z",
      overage_usd: 0,
      created: true,
    }];
  }
  async claimDispatch(input: ClaimDispatchInput): Promise<DispatchClaim> {
    const token = `test-token-${input.p_reservation_id}`;
    this.tokens.set(input.p_reservation_id, token);
    return { claimed: true, token };
  }
  async settle(input: SettleRpcInput): Promise<string> {
    return this.tokens.get(input.p_reservation_id) === input.p_claim_token ? "settled" : "conflict_frozen";
  }
  async release(): Promise<string> {
    return "released";
  }
}

export function testBudgetService(): BudgetService {
  return new BudgetService(new TestRpc(), new MemoryTracker());
}


