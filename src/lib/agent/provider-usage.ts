import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { getSupabaseServerConfig } from "@/lib/supabase/env";

const money = z.number().finite().nonnegative().refine(
  (value) => Math.abs(value * 1_000_000 - Math.round(value * 1_000_000)) < 1e-6,
  "Provider cost supports at most six decimal places.",
);

const providerUsageRecordSchema = z.object({
  providerRequestId: z.string().trim().min(8).max(200),
  reservationId: z.string().uuid(),
  teacherId: z.string().uuid(),
  runId: z.string().uuid(),
  reportedCostUsd: money,
  inputTokens: z.number().int().nonnegative().max(1_000_000),
  outputTokens: z.number().int().nonnegative().max(1_000_000),
}).strict().refine((record) => record.inputTokens > 0 || record.outputTokens > 0, {
  message: "Provider usage must include token metadata.",
});

export type ProviderUsageRecord = z.infer<typeof providerUsageRecordSchema>;

export type ProviderUsageImportStatus = "reconciled" | "duplicate";

export type ProviderUsageImportResult = {
  status: ProviderUsageImportStatus;
  usageId: string;
  reconciliation: string;
};

export type ProviderUsageStore = {
  findReservation(input: {
    reservationId: string;
    teacherId: string;
    runId: string;
  }): Promise<{ id: string; status: string } | null>;
  findUsage(providerRequestId: string): Promise<{
    id: string;
    reservationId: string;
    reportedCostUsd: number;
    inputTokens: number;
    outputTokens: number;
  } | null>;
  insertUsage(input: ProviderUsageRecord): Promise<{ id: string }>;
  reconcile(reservationId: string, usageId: string): Promise<string>;
};

export class ProviderUsageImportError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "ProviderUsageImportError";
  }
}

/**
 * Imports one trusted provider usage record and reconciles it with the
 * reservation. The record must come from a trusted server-side provider source;
 * it is never accepted from a browser or model request.
 */
export async function importProviderUsage(
  store: ProviderUsageStore,
  raw: unknown,
): Promise<ProviderUsageImportResult> {
  const record = providerUsageRecordSchema.parse(raw);
  const reservation = await store.findReservation({
    reservationId: record.reservationId,
    teacherId: record.teacherId,
    runId: record.runId,
  });
  if (!reservation) {
    throw new ProviderUsageImportError("Provider usage reservation scope is invalid.", "reservation_scope_mismatch");
  }

  let usage = await store.findUsage(record.providerRequestId);
  if (usage && (usage.reservationId !== record.reservationId
    || usage.reportedCostUsd !== record.reportedCostUsd
    || usage.inputTokens !== record.inputTokens
    || usage.outputTokens !== record.outputTokens)) {
    throw new ProviderUsageImportError("Provider request ID was already imported with different usage.", "provider_record_conflict");
  }

  if (!usage) {
    try {
      const inserted = await store.insertUsage(record);
      usage = {
        id: inserted.id,
        reservationId: record.reservationId,
        reportedCostUsd: record.reportedCostUsd,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
      };
    } catch (error) {
      // A concurrent importer may have inserted the same provider request ID.
      usage = await store.findUsage(record.providerRequestId);
      if (!usage) throw error;
      if (usage.reservationId !== record.reservationId
        || usage.reportedCostUsd !== record.reportedCostUsd
        || usage.inputTokens !== record.inputTokens
        || usage.outputTokens !== record.outputTokens) {
        throw new ProviderUsageImportError("Provider request ID was already imported with different usage.", "provider_record_conflict");
      }
    }
  }

  if (!usage) {
    throw new ProviderUsageImportError("Provider usage was not available after import.", "usage_missing");
  }
  const reconciliation = await store.reconcile(record.reservationId, usage.id);
  if (reconciliation !== "settled" && reconciliation !== "duplicate") {
    throw new ProviderUsageImportError("Provider usage reconciliation did not settle safely.", "reconciliation_conflict");
  }

  return {
    status: reconciliation === "duplicate" ? "duplicate" : "reconciled",
    usageId: usage.id,
    reconciliation,
  };
}

export type ProviderUsageBatchResult = {
  imported: ProviderUsageImportResult[];
  failures: Array<{ providerRequestId: string; code: string }>;
};

/**
 * Processes a provider page/batch. Records are independent; one malformed or
 * conflicting record never prevents safe processing of the others.
 */
export async function importProviderUsageBatch(
  store: ProviderUsageStore,
  records: unknown[],
): Promise<ProviderUsageBatchResult> {
  const imported: ProviderUsageImportResult[] = [];
  const failures: Array<{ providerRequestId: string; code: string }> = [];

  for (const raw of records) {
    try {
      imported.push(await importProviderUsage(store, raw));
    } catch (error) {
      const providerRequestId = raw && typeof raw === "object" && "providerRequestId" in raw
        ? String((raw as { providerRequestId?: unknown }).providerRequestId ?? "unknown")
        : "unknown";
      const code = error instanceof ProviderUsageImportError
        ? error.code
        : error instanceof z.ZodError
          ? "invalid_record"
          : "import_failed";
      failures.push({ providerRequestId, code });
    }
  }

  return { imported, failures };
}

export function createSupabaseProviderUsageStore(client: SupabaseClient): ProviderUsageStore {
  if (typeof window !== "undefined") {
    throw new Error("Provider usage importer is server-only.");
  }
  return {
    async findReservation({ reservationId, teacherId, runId }) {
      const { data, error } = await client
        .from("main_agent_budget_reservations")
        .select("id,status")
        .eq("id", reservationId)
        .eq("teacher_id", teacherId)
        .eq("run_id", runId)
        .maybeSingle();
      if (error) throw new Error(`Provider reservation lookup failed: ${error.message}`);
      return data ? { id: data.id as string, status: data.status as string } : null;
    },
    async findUsage(providerRequestId) {
      const { data, error } = await client
        .from("main_agent_provider_usage")
        .select("id,reservation_id,reported_cost_usd,input_tokens,output_tokens")
        .eq("provider_request_id", providerRequestId)
        .maybeSingle();
      if (error) throw new Error(`Provider usage lookup failed: ${error.message}`);
      return data ? {
        id: data.id as string,
        reservationId: data.reservation_id as string,
        reportedCostUsd: Number(data.reported_cost_usd),
        inputTokens: Number(data.input_tokens),
        outputTokens: Number(data.output_tokens),
      } : null;
    },
    async insertUsage(input) {
      const { data, error } = await client.from("main_agent_provider_usage").insert({
        reservation_id: input.reservationId,
        provider_request_id: input.providerRequestId,
        reported_cost_usd: input.reportedCostUsd,
        input_tokens: input.inputTokens,
        output_tokens: input.outputTokens,
      }).select("id").single();
      if (error || !data) throw new Error(`Provider usage insert failed: ${error?.message ?? "no row"}`);
      return { id: data.id as string };
    },
    async reconcile(reservationId, usageId) {
      const { data, error } = await client.rpc("main_agent_reconcile_from_provider_usage", {
        p_reservation_id: reservationId,
        p_provider_usage_id: usageId,
      });
      if (error) throw new Error(`Provider usage reconciliation failed: ${error.message}`);
      if (typeof data !== "string") throw new Error("Provider reconciliation returned a malformed result.");
      return data;
    },
  };
}

export function createServiceRoleProviderUsageStore(): ProviderUsageStore {
  if (typeof window !== "undefined") {
    throw new Error("Provider usage importer is server-only.");
  }
  const config = getSupabaseServerConfig();
  return createSupabaseProviderUsageStore(createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }));
}



