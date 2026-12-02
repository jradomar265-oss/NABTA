import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseServerConfig } from "@/lib/supabase/env";

import type {
  BudgetRpc,
  BudgetRpcRow,
  ClaimDispatchInput,
  DispatchClaim,
  ReleaseRpcInput,
  ReserveRpcInput,
  RunBudgetSnapshot,
  RunBudgetTracker,
  SettleRpcInput,
} from "./budget-service";
import { BudgetService } from "./budget-service";

/**
 * Server-only adapter for the Migration 043 RPCs.
 *
 * The service-role key must never be imported into client code or passed to the
 * model. The runtime integration must create this adapter inside server code.
 */
export function createSupabaseBudgetRpc(client: SupabaseClient): BudgetRpc {
  if (typeof window !== "undefined") {
    throw new Error("Budget RPC adapter is server-only.");
  }

  return {
    async reserve(input: ReserveRpcInput) {
      const { data, error } = await client.rpc("main_agent_reserve_budget", input);
      if (error) throw new Error(`Budget reservation RPC failed: ${error.message}`);
      return (data ?? []) as BudgetRpcRow[] | BudgetRpcRow;
    },

    async claimDispatch(input: ClaimDispatchInput): Promise<DispatchClaim> {
      const { data, error } = await client.rpc("main_agent_claim_dispatch", input);
      if (error) throw new Error(`Dispatch claim RPC failed: ${error.message}`);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row.claimed !== "boolean") {
        throw new Error("Dispatch claim RPC returned a malformed result.");
      }
      return {
        claimed: row.claimed,
        token: row.claim_token ?? null,
      };
    },

    async settle(input: SettleRpcInput) {
      const { data, error } = await client.rpc("main_agent_settle_budget", input);
      if (error) throw new Error(`Budget settlement RPC failed: ${error.message}`);
      if (typeof data !== "string") throw new Error("Budget settlement RPC returned a malformed result.");
      return data;
    },

    async release(input: ReleaseRpcInput) {
      const { data, error } = await client.rpc("main_agent_release_budget", input);
      if (error) throw new Error(`Budget release RPC failed: ${error.message}`);
      if (typeof data !== "string") throw new Error("Budget release RPC returned a malformed result.");
      return data;
    },
  };
}

/**
 * SQL is authoritative for per-run accounting. The tracker is read-only on the
 * SQL side; reservation/settlement functions update the run row transactionally.
 */
export function createSupabaseRunBudgetTracker(client: SupabaseClient): RunBudgetTracker {
  if (typeof window !== "undefined") throw new Error("Run budget tracker is server-only.");
  return {
    async read(runId: string): Promise<RunBudgetSnapshot> {
      const { data, error } = await client
        .from("main_agent_run_budgets")
        .select("settled_usd,reserved_usd")
        .eq("run_id", runId)
        .maybeSingle();
      if (error) throw new Error(`Run budget read failed: ${error.message}`);
      return {
        settledUsd: Number(data?.settled_usd ?? 0),
        reservedUsd: Number(data?.reserved_usd ?? 0),
      };
    },
    async addReserved() {
      // SQL has already updated the durable row.
    },
    async applySettlement() {
      // SQL has already updated the durable row.
    },
  };
}

export function createSupabaseBudgetRuntime(client: SupabaseClient): {
  rpc: BudgetRpc;
  tracker: RunBudgetTracker;
  budget: BudgetService;
} {
  const rpc = createSupabaseBudgetRpc(client);
  const tracker = createSupabaseRunBudgetTracker(client);
  return { rpc, tracker, budget: new BudgetService(rpc, tracker) };
}

/**
 * Creates a service-role client only when the server-only key is configured.
 * No fallback to a browser or teacher-scoped client is permitted.
 */
export function createServiceRoleBudgetRpc(): BudgetRpc {
  if (typeof window !== "undefined") {
    throw new Error("Budget RPC adapter is server-only.");
  }
  const config = getSupabaseServerConfig();
  const client = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return createSupabaseBudgetRpc(client);
}

export function createServiceRoleBudgetRuntime() {
  if (typeof window !== "undefined") {
    throw new Error("Budget runtime is server-only.");
  }
  const config = getSupabaseServerConfig();
  const client = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return createSupabaseBudgetRuntime(client);
}
