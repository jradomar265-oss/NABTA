// Paddle Sandbox checkout styling. Without --apply it only reads and prints the styles.
// With --apply it sends NABTA's colours (approved by the owner on 2026-12-05). Never prints a key.
import { readFileSync } from "node:fs";

import * as nextEnv from "@next/env";

import { readPaddleConfig } from "../../src/lib/billing/config";
import { paddle } from "../../src/lib/billing/paddle-api";

nextEnv.loadEnvConfig(process.cwd());
const loaded = readPaddleConfig();
if (!loaded.ok) throw new Error(loaded.reason);
const config = loaded.config;

async function main() {
  const current = await paddle<unknown>(config, "GET", "/checkout-styles");
  console.log(JSON.stringify(current, null, 2));
  if (!process.argv.includes("--apply")) return;
  const patch = JSON.parse(readFileSync("scripts/verify/paddle-checkout-styles.json", "utf8").replace(/^﻿/, ""));
  const response = await fetch(config.apiBase + "/checkout-styles", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const json = await response.json();
  // Field errors only: Paddle's error body names fields and rules, never the key.
  console.log(response.ok ? "UPDATED:\n" + JSON.stringify(json.data, null, 2) : `Paddle ${response.status}: ${JSON.stringify(json.error?.errors ?? json.error?.detail)}`);
  if (!response.ok) process.exit(1);
}
main().catch((error) => { console.log(`Paddle: ${error.status ?? ""} ${error.code ?? ""} ${error.message}`); process.exit(1); });
