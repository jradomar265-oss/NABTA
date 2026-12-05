import {
  AGENT_MAX_RUN_COST_USD,
  MODEL_PRICES,
  OPENAI_INPUT_USD_PER_MILLION,
  OPENAI_MAX_OUTPUT_TOKENS,
  OPENAI_OUTPUT_USD_PER_MILLION,
} from "./contracts";

/**
 * Server-only budget coordination boundary.
 *
 * This module deliberately does not create a Supabase client. The caller must
 * provide a service-role-backed BudgetRpc implementation from server code.
 * Never import this module in a client component or pass its RPC to the model.
 */

export const BUDGET_OPERATING_CEILING_USD = 0.70;
export const BUDGET_HARD_GUARD_USD = 1.00;

export type BudgetRpcRow = {
  reservation_id: string;
  amount_usd: number | string;
  status: string;
  expires_at: string;
  overage_usd?: number | string | null;
  created?: boolean;
};

export type DispatchClaim = {
  claimed: boolean;
  token: string | null;
};

export type ReserveRpcInput = {
  p_attempt_key: string;
  p_run_id: string;
  p_teacher_id: string;
  p_model: string;
  p_amount: number;
  p_ttl_seconds: number;
};

export type ClaimDispatchInput = {
  p_reservation_id: string;
  p_teacher_id: string;
  p_run_id: string;
};

export type SettleRpcInput = {
  p_reservation_id: string;
  p_teacher_id: string;
  p_claim_token: string;
  p_outcome: "succeeded" | "ambiguous";
  p_actual_cost: number;
  p_input_tokens: number;
  p_output_tokens: number;
};

export type ReleaseRpcInput = {
  p_reservation_id: string;
  p_teacher_id: string;
  p_run_id: string;
};

/**
 * Adapter contract for Migration 043:
 *   main_agent_reserve_budget(...)
 *   main_agent_settle_budget(...)
 *
 * The service-role client must be created and owned by server integration code.
 */
export type BudgetRpc = {
  reserve(input: ReserveRpcInput): Promise<BudgetRpcRow[] | BudgetRpcRow>;
  claimDispatch(input: ClaimDispatchInput): Promise<DispatchClaim>;
  settle(input: SettleRpcInput): Promise<string>;
  release(input: ReleaseRpcInput): Promise<string>;
};

export type RunBudgetSnapshot = {
  settledUsd: number;
  reservedUsd: number;
};

/**
 * Migration 043 does not enforce the per-run ceiling. This tracker must be
 * backed by durable server state before production use. Tests use memory.
 */
export type RunBudgetTracker = {
  read(runId: string): Promise<RunBudgetSnapshot>;
  addReserved(runId: string, amountUsd: number): Promise<void>;
  applySettlement(runId: string, settledDeltaUsd: number, reservedDeltaUsd: number): Promise<void>;
};

export type Reservation = {
  id: string;
  runId: string;
  teacherId: string;
  model: string;
  amountUsd: number;
  status: string;
  expiresAt: string;
  overageUsd: number;
};

export type ReserveInput = {
  attemptKey: string;
  runId: string;
  teacherId: string;
  model: string;
  amountUsd: number;
  ttlSeconds?: number;
};

export type ReserveResult =
  | { reserved: true; created: boolean; reservation: Reservation; reason: null }
  | { reserved: false; created: false; reservation: Reservation | null; reason: "duplicate_attempt" | "not_reserved" };

export type SettlementUsage = {
  inputTokens: number;
  outputTokens: number;
  actualCostUsd: number;
};

export type SettlementResult =
  | { kind: "settled"; rpcResult: "settled" }
  | { kind: "released"; rpcResult: "released" }
  | { kind: "ambiguous"; rpcResult: "ambiguous" }
  | { kind: "duplicate"; rpcResult: "duplicate" };

export type ClassifiedProviderError = "failed" | "ambiguous";

export class BudgetServiceError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "BudgetServiceError";
  }
}

export class BudgetConflictError extends BudgetServiceError {
  constructor(message: string) {
    super(message, "budget_conflict");
    this.name = "BudgetConflictError";
  }
}

export function normalizeUsd(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new BudgetServiceError("Invalid monetary amount.", "invalid_money");
  }
  const scaled = value * 1_000_000;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw new BudgetServiceError("Monetary amounts support at most six decimal places.", "invalid_money");
  }
  return Math.round(scaled) / 1_000_000;
}

export function estimateRequestCost(input: {
  inputChars: number;
  maxOutputTokens?: number;
  model?: string;
}): number {
  if (!Number.isFinite(input.inputChars) || input.inputChars < 0) {
    throw new BudgetServiceError("Invalid input size.", "invalid_estimate");
  }
  const maxOutput = input.maxOutputTokens ?? OPENAI_MAX_OUTPUT_TOKENS;
  if (!Number.isFinite(maxOutput) || maxOutput < 0) {
    throw new BudgetServiceError("Invalid output token limit.", "invalid_estimate");
  }
  const price = MODEL_PRICES[input.model ?? ""];
  const inputCost = (input.inputChars / 4 / 1_000_000) * (price?.input ?? OPENAI_INPUT_USD_PER_MILLION);
  const outputCost = (maxOutput / 1_000_000) * (price?.output ?? OPENAI_OUTPUT_USD_PER_MILLION);
  return Math.max(Math.round((inputCost + outputCost) * 1_000_000) / 1_000_000, 0.000001);
}

export function assertRunBudget(
  snapshot: RunBudgetSnapshot,
  estimatedUsd: number,
  ceilingUsd: number = AGENT_MAX_RUN_COST_USD,
): void {
  const settled = normalizeUsd(snapshot.settledUsd);
  const reserved = normalizeUsd(snapshot.reservedUsd);
  const estimate = normalizeUsd(estimatedUsd);
  const effectiveCeiling = Math.min(ceilingUsd, AGENT_MAX_RUN_COST_USD);
  if (effectiveCeiling <= 0) {
    throw new BudgetServiceError("Invalid run budget ceiling.", "invalid_ceiling");
  }
  if (settled + reserved + estimate > effectiveCeiling) {
    throw new BudgetServiceError("Run budget ceiling exceeded.", "run_budget_exceeded");
  }
}

export function attemptKey(runId: string, requestSequence: number): string {
  if (!runId) throw new BudgetServiceError("A run ID is required.", "invalid_attempt");
  if (!Number.isInteger(requestSequence) || requestSequence < 0) {
    throw new BudgetServiceError("A non-negative request sequence is required.", "invalid_attempt");
  }
  return `${runId}:${requestSequence}`;
}

function reservationParamsMatch(a: ReserveInput, b: ReserveInput): boolean {
  return a.runId === b.runId
    && a.teacherId === b.teacherId
    && a.model === b.model
    && a.amountUsd === b.amountUsd;
}

function requireRow(row: BudgetRpcRow | undefined): BudgetRpcRow {
  if (!row) throw new BudgetServiceError("Budget reservation returned no row.", "reservation_missing");
  return row;
}

function reservationFromRow(
  row: BudgetRpcRow,
  input: ReserveInput,
): Reservation {
  return {
    id: row.reservation_id,
    runId: input.runId,
    teacherId: input.teacherId,
    model: input.model,
    amountUsd: normalizeUsd(Number(row.amount_usd)),
    status: row.status,
    expiresAt: row.expires_at,
    overageUsd: normalizeUsd(Number(row.overage_usd ?? 0)),
  };
}

export function classifyProviderError(error: unknown): ClassifiedProviderError {
  if (!error || typeof error !== "object") return "ambiguous";
  const value = error as { name?: unknown; code?: unknown; status?: unknown };
  const name = typeof value.name === "string" ? value.name : "";
  const code = typeof value.code === "string" ? value.code : "";
  const status = typeof value.status === "number" ? value.status : null;

  if (name === "AbortError" || name === "TimeoutError" || /timeout|abort|network|econn|socket/i.test(code)) {
    return "ambiguous";
  }
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return "failed";
  }
  // 429 and 5xx may occur after provider-side work; never call them confirmed failures.
  return "ambiguous";
}

export class BudgetService {
  /**
   * Process-local attempt memory is supplemental duplicate protection. Durable
   * authorization comes only from the dispatch-claim RPC.
   */
  private readonly attempts = new Map<string, { input: ReserveInput; reservation: Reservation }>();
  private readonly claimedReservations = new Set<string>();

  constructor(
    private readonly rpc: BudgetRpc,
    private readonly runBudget: RunBudgetTracker,
  ) {
    if (typeof window !== "undefined") {
      throw new BudgetServiceError("BudgetService is server-only.", "server_only");
    }
  }

  /**
   * Allocates budget only. A successful reserve is not authorization to call
   * the provider; claimDispatch() must succeed first.
   */
  async reserve(input: ReserveInput): Promise<ReserveResult> {
    if (input.attemptKey.length < 8 || input.attemptKey.length > 180) {
      throw new BudgetServiceError("Invalid attempt key.", "invalid_attempt");
    }
    const normalized: ReserveInput = {
      ...input,
      amountUsd: normalizeUsd(input.amountUsd),
    };
    if (normalized.amountUsd <= 0) {
      throw new BudgetServiceError("Reservation amount must be positive.", "invalid_amount");
    }
    if (normalized.amountUsd > 0.25) {
      throw new BudgetServiceError("A single reservation cannot exceed $0.25.", "invalid_amount");
    }

    const prior = this.attempts.get(input.attemptKey);
    if (prior) {
      if (!reservationParamsMatch(prior.input, normalized)) {
        throw new BudgetConflictError("Attempt key reused with different reservation parameters.");
      }
      return { reserved: false, created: false, reservation: prior.reservation, reason: "duplicate_attempt" };
    }

    const snapshot = await this.runBudget.read(input.runId);
    assertRunBudget(snapshot, normalized.amountUsd);

    const raw = await this.rpc.reserve({
      p_attempt_key: input.attemptKey,
      p_run_id: input.runId,
      p_teacher_id: input.teacherId,
      p_model: input.model,
      p_amount: normalized.amountUsd,
      p_ttl_seconds: input.ttlSeconds ?? 300,
    });
    const row = requireRow(Array.isArray(raw) ? raw[0] : raw);
    const reservation = reservationFromRow(row, normalized);
    const created = row.created === true;
    this.attempts.set(input.attemptKey, { input: normalized, reservation });

    if (reservation.status !== "reserved") {
      return { reserved: false, created: false, reservation, reason: "not_reserved" };
    }

    if (created) await this.runBudget.addReserved(input.runId, reservation.amountUsd);
    return { reserved: true, created, reservation, reason: null };
  }

  /**
   * Atomically claims a reserved attempt for provider dispatch. Only a true
   * return authorizes the caller to send the provider request. False is final
   * for that reservation; a new attempt requires a new reservation.
   */
  async claimDispatch(reservation: Reservation): Promise<DispatchClaim> {
    if (reservation.status !== "reserved") return { claimed: false, token: null };
    if (this.claimedReservations.has(reservation.id)) return { claimed: false, token: null };

    const result = await this.rpc.claimDispatch({
      p_reservation_id: reservation.id,
      p_teacher_id: reservation.teacherId,
      p_run_id: reservation.runId,
    });
    if (!result || typeof result !== "object" || typeof result.claimed !== "boolean") {
      throw new BudgetServiceError("Malformed dispatch-claim result.", "invalid_claim_result");
    }
    if (!result.claimed) {
      if (result.token !== null) {
        throw new BudgetServiceError("Malformed dispatch-claim result.", "invalid_claim_result");
      }
      return { claimed: false, token: null };
    }
    if (typeof result.token !== "string" || result.token.length < 8) {
      throw new BudgetServiceError("Malformed dispatch-claim token.", "invalid_claim_result");
    }

    this.claimedReservations.add(reservation.id);
    reservation.status = "dispatched";
    return { claimed: true, token: result.token };
  }

  async settleSuccess(
    reservation: Reservation,
    claimToken: string,
    usage: SettlementUsage,
  ): Promise<SettlementResult> {
    const actual = normalizeUsd(usage.actualCostUsd);
    if (!Number.isInteger(usage.inputTokens) || usage.inputTokens < 0
      || !Number.isInteger(usage.outputTokens) || usage.outputTokens < 0) {
      throw new BudgetServiceError("Invalid token usage.", "invalid_usage");
    }
    return this.settle(reservation, claimToken, "succeeded", actual, usage.inputTokens, usage.outputTokens);
  }

  /** Pre-dispatch definite failure only; dispatched reservations need settlement. */
  async releaseBeforeDispatch(reservation: Reservation): Promise<SettlementResult> {
    if (reservation.status !== "reserved") {
      throw new BudgetServiceError("Pre-dispatch release requires a reserved reservation.", "dispatch_already_claimed");
    }
    const rpcResult = await this.rpc.release({
      p_reservation_id: reservation.id,
      p_teacher_id: reservation.teacherId,
      p_run_id: reservation.runId,
    });
    if (rpcResult === "duplicate") return { kind: "duplicate", rpcResult };
    if (rpcResult !== "released") {
      throw new BudgetServiceError("Invalid pre-dispatch release result.", "invalid_settlement_result");
    }
    await this.runBudget.applySettlement(reservation.runId, 0, -reservation.amountUsd);
    return { kind: "released", rpcResult };
  }

  async settleAmbiguous(
    reservation: Reservation,
    claimToken: string,
    usage?: SettlementUsage,
  ): Promise<SettlementResult> {
    const actual = usage ? normalizeUsd(usage.actualCostUsd) : 0;
    const inputTokens = usage?.inputTokens ?? 0;
    const outputTokens = usage?.outputTokens ?? 0;
    if (!Number.isInteger(inputTokens) || inputTokens < 0 || !Number.isInteger(outputTokens) || outputTokens < 0) {
      throw new BudgetServiceError("Invalid token usage.", "invalid_usage");
    }
    return this.settle(reservation, claimToken, "ambiguous", actual, inputTokens, outputTokens);
  }

  private async settle(
    reservation: Reservation,
    claimToken: string,
    outcome: "succeeded" | "ambiguous",
    actualCostUsd: number,
    inputTokens: number,
    outputTokens: number,
  ): Promise<SettlementResult> {
    if (reservation.status !== "dispatched") {
      throw new BudgetServiceError("Settlement requires a dispatched reservation.", "dispatch_required");
    }
    if (typeof claimToken !== "string" || claimToken.length < 8) {
      throw new BudgetServiceError("A valid dispatch claim token is required.", "claim_token_required");
    }

    const rpcResult = await this.rpc.settle({
      p_reservation_id: reservation.id,
      p_teacher_id: reservation.teacherId,
      p_claim_token: claimToken,
      p_outcome: outcome,
      p_actual_cost: actualCostUsd,
      p_input_tokens: inputTokens,
      p_output_tokens: outputTokens,
    });

    if (rpcResult === "conflict_frozen") {
      throw new BudgetConflictError("Conflicting settlement; budget is frozen.");
    }

    const allowed = outcome === "succeeded"
      ? rpcResult === "settled" || rpcResult === "duplicate"
      : rpcResult === "ambiguous" || rpcResult === "duplicate";
    if (!allowed) {
      throw new BudgetServiceError("Settlement result does not match the requested outcome.", "invalid_settlement_result");
    }

    if (rpcResult === "settled") {
      await this.runBudget.applySettlement(reservation.runId, actualCostUsd, -reservation.amountUsd);
      return { kind: "settled", rpcResult };
    }
    if (rpcResult === "ambiguous") {
      return { kind: "ambiguous", rpcResult };
    }
    if (rpcResult === "duplicate") {
      return { kind: "duplicate", rpcResult };
    }
    throw new BudgetServiceError("Unexpected settlement result.", "invalid_settlement_result");
  }
}
