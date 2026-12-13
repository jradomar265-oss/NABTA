import { createHash } from "node:crypto";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "consumed";

export type ApprovalRecord = {
  run_id: string;
  plan_revision: number;
  step_id: string;
  tool_id: string;
  plan_hash: string;
  input_hash: string;
  status: ApprovalStatus;
  approved_by: string | null;
  expires_at: string;
  consumed_at: string | null;
};

export type ApprovalExpectation = {
  runId: string;
  planRevision: number;
  stepId: string;
  toolId: string;
  planHash: string;
  inputHash: string;
};

export type ApprovalFailure =
  | "not_approved"
  | "replay"
  | "expired"
  | "run_mismatch"
  | "revision_mismatch"
  | "step_mismatch"
  | "tool_mismatch"
  | "plan_hash_mismatch"
  | "input_hash_mismatch";

export type ApprovalCheck =
  | { ok: true }
  | { ok: false; reason: ApprovalFailure };

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== undefined) output[key] = canonicalValue(item);
    }
    return output;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalValue(value));
}

export function planHash(plan: unknown): string {
  return createHash("sha256").update(canonicalJson(plan)).digest("base64url");
}

/** Whether an approval can still be decided: pending and not past its expiry. */
export function approvalOpen(approval: { status?: string | null; expires_at?: string | null } | null | undefined, now = Date.now()): boolean {
  return approval?.status === "pending" && Boolean(approval.expires_at) && Date.parse(approval.expires_at as string) > now;
}

export function inputHash(toolId: string, input: unknown): string {
  return createHash("sha256").update(canonicalJson({ toolId, input })).digest("base64url");
}

/**
 * Pure pre-execution approval gate. The caller must persist consumed_at in the
 * same transaction that performs the approved action; this function never writes.
 */
export function checkApproval(
  record: ApprovalRecord,
  expected: ApprovalExpectation,
  now: Date = new Date(),
): ApprovalCheck {
  if (record.status !== "approved" || !record.approved_by) {
    return { ok: false, reason: "not_approved" };
  }
  if (record.consumed_at !== null) return { ok: false, reason: "replay" };
  const expiresAt = Date.parse(record.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) {
    return { ok: false, reason: "expired" };
  }
  if (record.run_id !== expected.runId) return { ok: false, reason: "run_mismatch" };
  if (record.plan_revision !== expected.planRevision) return { ok: false, reason: "revision_mismatch" };
  if (record.step_id !== expected.stepId) return { ok: false, reason: "step_mismatch" };
  if (record.tool_id !== expected.toolId) return { ok: false, reason: "tool_mismatch" };
  if (record.plan_hash !== expected.planHash) return { ok: false, reason: "plan_hash_mismatch" };
  if (record.input_hash !== expected.inputHash) return { ok: false, reason: "input_hash_mismatch" };
  return { ok: true };
}
