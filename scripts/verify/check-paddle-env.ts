// Checks the Paddle settings in .env.local with the app's own rules. Prints names and
// reasons only, never a value.
import * as nextEnv from "@next/env";

import { readPaddleConfig } from "../../src/lib/billing/config";

nextEnv.loadEnvConfig(process.cwd());
const result = readPaddleConfig();
if (result.ok) {
  console.log("OK: Paddle Sandbox settings are complete and valid.");
} else {
  console.log(`NOT READY: ${result.reason}`);
  if (result.missing?.length) console.log(`Check: ${result.missing.join(", ")}`);
}
