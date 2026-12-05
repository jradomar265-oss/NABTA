// Reads the six configured prices from Paddle Sandbox (read-only) and compares them with
// the approved plans. Prints amounts and periods only, never a key.
import * as nextEnv from "@next/env";

import { readPaddleConfig } from "../../src/lib/billing/config";
import { paddle } from "../../src/lib/billing/paddle-api";
import { PLANS } from "../../src/lib/plans";

nextEnv.loadEnvConfig(process.cwd());
const loaded = readPaddleConfig();
if (!loaded.ok) throw new Error(loaded.reason);
const config = loaded.config;

type Price = { id: string; status: string; unit_price: { amount: string; currency_code: string }; billing_cycle: { interval: string; frequency: number } | null };

async function main() {
let failed = 0;
for (const plan of PLANS) {
  for (const period of ["monthly", "annual"] as const) {
    const id = config.prices[`${plan.id}_${period}`];
    try {
      const price = await paddle<Price>(config, "GET", `/prices/${id}`);
      const dollars = Number(price.unit_price.amount) / 100;
      const interval = price.billing_cycle ? `${price.billing_cycle.frequency} ${price.billing_cycle.interval}` : "one-time";
      const expected = period === "monthly" ? plan.monthly : plan.annual;
      const wantInterval = period === "monthly" ? "1 month" : "1 year";
      const ok = price.status === "active" && price.unit_price.currency_code === "USD" && dollars === expected && interval === wantInterval;
      if (!ok) failed++;
      console.log(`${ok ? "PASS" : "FAIL"} ${plan.name} ${period}: ${price.unit_price.currency_code} ${dollars} every ${interval} (${price.status}); expected USD ${expected} every ${wantInterval}`);
    } catch (error) {
      failed++;
      console.log(`FAIL ${plan.name} ${period}: Paddle could not read this price (${(error as Error).message})`);
    }
  }
}
console.log(failed ? `${failed} problem(s)` : "All six prices match.");
}
main();
