/** Why a school cancels. Asked once, in the cancel flow, to show one real alternative. Not stored yet. */
export const CANCEL_REASONS = [
  { id: "price", label: "It costs too much" },
  { id: "not_used", label: "Teachers or students are not using it enough" },
  { id: "teachers", label: "It was hard to get teachers started" },
  { id: "missing", label: "Something we need is missing" },
  { id: "other_tool", label: "We are moving to another tool" },
  { id: "pause", label: "The school year or term is ending" },
  { id: "other", label: "Another reason" },
] as const;

export type CancelReason = (typeof CANCEL_REASONS)[number]["id"];
export const CANCEL_REASON_IDS = CANCEL_REASONS.map((reason) => reason.id) as [CancelReason, ...CancelReason[]];
