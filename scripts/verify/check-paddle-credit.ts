// Read-only: shows a Paddle Sandbox customer's recent transactions and credit balance,
// to see what a plan change did to money. Prints amounts only, never a key or an email.
// Usage: tsx scripts/verify/check-paddle-credit.ts <ctm_id>
import * as nextEnv from "@next/env";

import { readPaddleConfig } from "../../src/lib/billing/config";
import { paddle } from "../../src/lib/billing/paddle-api";

nextEnv.loadEnvConfig(process.cwd());
const loaded = readPaddleConfig();
if (!loaded.ok) throw new Error(loaded.reason);
const config = loaded.config;

type Txn = {
  id: string; status: string; origin: string; created_at: string;
  details?: { totals?: { grand_total?: string; credit?: string; balance?: string; currency_code?: string } };
};
type Balance = { currency_code: string; balance: { available: string; reserved: string; used: string } };

async function main() {
  const customer = process.argv[2];
  if (!/^ctm_[a-z0-9]+$/.test(customer ?? "")) throw new Error("Pass a ctm_ id.");
  const txns = await paddle<Txn[]>(config, "GET", `/transactions?customer_id=${customer}&per_page=10&order_by=created_at[DESC]`);
  for (const t of txns) {
    const x = t.details?.totals ?? {};
    console.log(`${t.created_at} ${t.status} origin=${t.origin} grand_total=${Number(x.grand_total ?? 0) / 100} credit=${Number(x.credit ?? 0) / 100} balance=${Number(x.balance ?? 0) / 100} ${x.currency_code ?? ""}`);
  }
  const balances = await paddle<Balance[]>(config, "GET", `/customers/${customer}/credit-balances`);
  for (const b of balances) console.log(`credit ${b.currency_code}: available=${Number(b.balance.available) / 100} reserved=${Number(b.balance.reserved) / 100} used=${Number(b.balance.used) / 100}`);
  if (!balances.length) console.log("no credit balance");
}
main();
