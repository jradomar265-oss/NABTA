import { fileURLToPath } from "node:url";
// Starts the built app against the local demo backend. Every service address is local,
// so no real database and no AI provider can be reached.
import "./fakebase.mjs";
import { spawn } from "node:child_process";
import { REPO } from "./db.mjs";
const app = spawn(process.execPath, [REPO + "\\node_modules\\next\\dist\\bin\\next", "start", "-p", "3100", "-H", "127.0.0.1"], {
  cwd: REPO, stdio: "inherit",
  env: {
    ...process.env, SUPABASE_ENV: "local", LOCAL_SUPABASE_URL: "http://127.0.0.1:54999", LOCAL_SUPABASE_ANON_KEY: "demo-anon-key", LOCAL_SUPABASE_SERVICE_ROLE_KEY: "demo-service-key",
    CLOUD_SUPABASE_URL: "http://127.0.0.1:9", CLOUD_SUPABASE_ANON_KEY: "x", CLOUD_SUPABASE_SERVICE_ROLE_KEY: "x",
    AI_PROVIDER: "mock", AI_API_KEY: "disabled", AI_BASE_URL: "http://127.0.0.1:9", NEXT_TELEMETRY_DISABLED: "1",
    // Invented Paddle values: the webhook test signs with this secret; no request can reach Paddle.
    ...(process.env.DEMO_PADDLE === "1" ? {
      PADDLE_ENV: "sandbox", PADDLE_API_KEY: "pdl_sdbx_apikey_invented", PADDLE_WEBHOOK_SECRET: "pdl_ntfset_testsecret",
      NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: "test_invented",
      PADDLE_PRICE_CORE_MONTHLY: "pri_coremonthly", PADDLE_PRICE_CORE_ANNUAL: "pri_coreannual",
      PADDLE_PRICE_GROWTH_MONTHLY: "pri_growthmonthly", PADDLE_PRICE_GROWTH_ANNUAL: "pri_growthannual",
      PADDLE_PRICE_SCALE_MONTHLY: "pri_scalemonthly", PADDLE_PRICE_SCALE_ANNUAL: "pri_scaleannual",
    } : {}),
    NODE_OPTIONS: `--require "${fileURLToPath(new URL("./exfat.cjs", import.meta.url)).replace(/\\/g, "/")}"`,
  },
});
process.on("exit", () => app.kill());
