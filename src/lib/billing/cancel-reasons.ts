/**
 * Why a school cancels. Asked once, in the cancel flow, to show one real alternative. Not stored yet.
 * The words for each reason are in the school-subscription catalogue (`cancel.reasons`).
 */
export const CANCEL_REASONS = [
  { id: "price" },
  { id: "not_used" },
  { id: "teachers" },
  { id: "missing" },
  { id: "other_tool" },
  { id: "pause" },
  { id: "other" },
] as const;

export type CancelReason = (typeof CANCEL_REASONS)[number]["id"];
export const CANCEL_REASON_IDS = CANCEL_REASONS.map((reason) => reason.id) as [CancelReason, ...CancelReason[]];
