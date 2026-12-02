import assert from "node:assert/strict";

import {
  createServiceRoleProviderUsageStore,
  importProviderUsage,
  importProviderUsageBatch,
  ProviderUsageImportError,
  type ProviderUsageRecord,
  type ProviderUsageStore,
} from "../../src/lib/agent/provider-usage";

const reservationId = "11111111-1111-4111-8111-111111111111";
const teacherId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const runId = "22222222-2222-4222-8222-222222222222";
const record: ProviderUsageRecord = {
  providerRequestId: "provider-request-0001",
  reservationId,
  teacherId,
  runId,
  reportedCostUsd: 0.002,
  inputTokens: 10,
  outputTokens: 5,
};

class Store implements ProviderUsageStore {
  usages: Array<{ id: string; providerRequestId: string; reservationId: string; reportedCostUsd: number; inputTokens: number; outputTokens: number }> = [];
  reconciled: string[] = [];
  async findReservation(input: { reservationId: string; teacherId: string; runId: string }) {
    return input.reservationId === reservationId && input.teacherId === teacherId && input.runId === runId
      ? { id: reservationId, status: "ambiguous" }
      : null;
  }
  async findUsage(providerRequestId: string) {
    const row = this.usages.find((item) => item.providerRequestId === providerRequestId);
    return row ? { id: row.id, reservationId: row.reservationId, reportedCostUsd: row.reportedCostUsd, inputTokens: row.inputTokens, outputTokens: row.outputTokens } : null;
  }
  async insertUsage(input: ProviderUsageRecord) {
    const id = `usage-${this.usages.length + 1}`;
    this.usages.push({ id, providerRequestId: input.providerRequestId, reservationId: input.reservationId, reportedCostUsd: input.reportedCostUsd, inputTokens: input.inputTokens, outputTokens: input.outputTokens });
    return { id };
  }
  async reconcile(reservation: string, usage: string) {
    const key = `${reservation}:${usage}`;
    if (this.reconciled.includes(key)) return "duplicate";
    this.reconciled.push(key);
    return "settled";
  }
}

async function main() {
  const store = new Store();
  const first = await importProviderUsage(store, record);
  assert.equal(first.status, "reconciled");
  assert.equal(first.reconciliation, "settled");
  const second = await importProviderUsage(store, record);
  assert.equal(second.status, "duplicate");
  assert.equal(store.usages.length, 1);
  assert.equal(store.reconciled.length, 1);
  console.log("PROVIDER_USAGE_IDEMPOTENT=PASS");

  await assert.rejects(importProviderUsage(store, { ...record, reportedCostUsd: 0.003 }), /different usage/);
  console.log("PROVIDER_USAGE_CONFLICTING_REPLAY=PASS");

  await assert.rejects(importProviderUsage(store, { ...record, providerRequestId: "different-request" , reservationId: "33333333-3333-4333-8333-333333333333" }), ProviderUsageImportError);
  await assert.rejects(importProviderUsage(store, { ...record, inputTokens: 0, outputTokens: 0, providerRequestId: "zero-tokens" }), /token metadata/);
  console.log("PROVIDER_USAGE_INVALID_RECORD=PASS");
  console.log("PROVIDER_USAGE_OWNERSHIP=PASS");

  const batch = await importProviderUsageBatch(store, [
    { ...record, providerRequestId: "provider-request-0002" },
    { ...record, providerRequestId: "provider-request-bad", reportedCostUsd: -1 },
  ]);
  assert.equal(batch.imported.length, 1);
  assert.equal(batch.failures.length, 1);
  assert.equal(batch.failures[0].code, "invalid_record");
  console.log("PROVIDER_USAGE_BATCH_PARTIAL_FAILURE=PASS");

  assert.throws(() => createServiceRoleProviderUsageStore());
  console.log("PROVIDER_USAGE_SERVICE_ROLE_FAIL_CLOSED=PASS");
  console.log("PROVIDER_USAGE_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });


