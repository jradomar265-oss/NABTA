import {
  MODEL_PRICES,
  OPENAI_INPUT_USD_PER_MILLION,
  OPENAI_OUTPUT_USD_PER_MILLION,
} from "./contracts";
import {
  BudgetService,
  BudgetServiceError,
  type Reservation,
  type SettlementUsage,
} from "./budget-service";

export type ProviderUsage = {
  inputTokens: number;
  outputTokens: number;
};

export type BudgetedProviderResult<T> = {
  value: T;
  usage: ProviderUsage | null;
};

export type BudgetedExecutionInput<T> = {
  budget: BudgetService;
  reservation: {
    attemptKey: string;
    runId: string;
    teacherId: string;
    model: string;
    amountUsd: number;
    ttlSeconds?: number;
  };
  provider: () => Promise<BudgetedProviderResult<T>>;
  onProviderStarted?: () => void;
};

export function providerUsageCost(usage: ProviderUsage, model = ""): number {
  if (!Number.isInteger(usage.inputTokens) || usage.inputTokens < 0
    || !Number.isInteger(usage.outputTokens) || usage.outputTokens < 0
    || usage.inputTokens === 0 && usage.outputTokens === 0) {
    throw new BudgetServiceError("Provider usage is unavailable or invalid.", "usage_unavailable");
  }
  return Math.round((
    (usage.inputTokens / 1_000_000) * (MODEL_PRICES[model]?.input ?? OPENAI_INPUT_USD_PER_MILLION)
    + (usage.outputTokens / 1_000_000) * (MODEL_PRICES[model]?.output ?? OPENAI_OUTPUT_USD_PER_MILLION)
  ) * 1_000_000) / 1_000_000;
}

/**
 * Shared reserve → claim → provider → settle lifecycle.
 *
 * The provider callback is invoked only after a successful durable dispatch
 * claim. A failure after that point is never treated as a pre-dispatch failure.
 */
export async function executeBudgetedProvider<T>(
  input: BudgetedExecutionInput<T>,
): Promise<T> {
  const reserved = await input.budget.reserve(input.reservation);
  if (!reserved.reserved || !reserved.reservation) {
    throw new BudgetServiceError("Budget reservation was not granted.", "reservation_denied");
  }

  const reservation: Reservation = reserved.reservation;
  let claim;
  try {
    claim = await input.budget.claimDispatch(reservation);
  } catch (error) {
    // No provider request has been made. Leave the reservation for expiry or
    // trusted reconciliation; do not invent a release after an RPC failure.
    throw error;
  }

  if (!claim.claimed || !claim.token) {
    try {
      await input.budget.releaseBeforeDispatch(reservation);
    } catch {
      // A concurrent worker may have claimed it; leave it fail-closed.
    }
    throw new BudgetServiceError("Dispatch claim was not granted.", "dispatch_claim_denied");
  }

  input.onProviderStarted?.();

  let result: BudgetedProviderResult<T>;
  try {
    result = await input.provider();
  } catch {
    // The provider request may have reached the provider. Never release a
    // dispatched reservation as a pre-dispatch failure.
    try {
      await input.budget.settleAmbiguous(reservation, claim.token);
    } catch {
      throw new BudgetServiceError("Provider failed and ambiguous settlement could not be recorded.", "ambiguous_settlement_failed");
    }
    throw new BudgetServiceError("Provider request outcome is ambiguous.", "provider_ambiguous");
  }

  if (!result.usage) {
    try {
      await input.budget.settleAmbiguous(reservation, claim.token);
    } catch {
      throw new BudgetServiceError("Provider usage is unavailable and ambiguous settlement could not be recorded.", "ambiguous_settlement_failed");
    }
    throw new BudgetServiceError("Provider usage is unavailable.", "usage_unavailable");
  }

  let actualCostUsd: number;
  try {
    actualCostUsd = providerUsageCost(result.usage, input.reservation.model);
  } catch {
    await input.budget.settleAmbiguous(reservation, claim.token);
    throw new BudgetServiceError("Provider usage is invalid.", "usage_unavailable");
  }

  const usage: SettlementUsage = {
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    actualCostUsd,
  };

  await input.budget.settleSuccess(reservation, claim.token, usage);
  return result.value;
}
