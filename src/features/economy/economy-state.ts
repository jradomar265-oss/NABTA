export type WalletValueState = {
  available: boolean;
  value: number | null;
};

export function walletValueState(walletXp: number | null, error: boolean): WalletValueState {
  if (error || walletXp === null) return { available: false, value: null };
  return { available: true, value: walletXp };
}

export type CollectionState = "error" | "empty" | "ready";

export function collectionState(error: boolean, rows: readonly unknown[] | null): CollectionState {
  if (error || rows === null) return "error";
  return rows.length === 0 ? "empty" : "ready";
}

export function transactionSign(entryType: "credit" | "debit"): "+" | "−" {
  return entryType === "credit" ? "+" : "−";
}

export type ShopAvailabilityState = "enabled" | "disabled" | "unavailable";

export function shopAvailabilityState(
  statusError: boolean,
  enabled: boolean | null,
): ShopAvailabilityState {
  if (statusError) return "unavailable";
  return enabled === true ? "enabled" : "disabled";
}

export type LoadErrorLike = { code?: string | null; message?: string | null };

const NON_RETRYABLE_CODES = new Set([
  "42501", "PGRST301", "PGRST302", "PGRST205", "42P01", "42703",
]);
const RETRYABLE_CODES = new Set(["PGRST000", "PGRST001", "PGRST002", "PGRST003"]);

export function isRetryableLoadError(error: LoadErrorLike | null): boolean {
  if (!error) return false;
  if (error.code && NON_RETRYABLE_CODES.has(error.code)) return false;
  if (error.code && RETRYABLE_CODES.has(error.code)) return true;
  if (error.code) return false;
  return /fetch|network|timeout|temporar|connection|econn|503|502|504/i.test(error.message ?? "");
}