import { fileURLToPath } from "node:url";
// Starts the built app against the local demo backend. Every service address is local,
// so no real database and no AI provider can be reached.
import "./fakebase.mjs";
import { spawn } from "node:child_process";
import { REPO } from "./db.mjs";
import { createServer } from "node:http";
import { fakeBank } from "./fake-bank.mjs";

// DEMO_AI=fake: a local stand-in for the model that answers every request with the invented
// practice bank, so the bank flow can be clicked through without any paid call.
const fakeAi = process.env.DEMO_AI === "fake";
if (fakeAi) {
  createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const text = JSON.parse(body || "{}").messages?.map((m) => m.content).join("\n") ?? "";
      let content;
      if (text.includes("learning companion")) {
        // The study buddy: quote the lesson, and say whether the plan's focus reached the prompt.
        const lesson = (text.split("Lesson text:\n")[1] ?? "").split("\n")[0].slice(0, 60);
        const focus = !text.includes("their own practice plan") ? "without a plan focus"
          : text.includes("Their answers showed this mistake") ? "focused on your plan's objective and mistake" : "focused on your plan's objective";
        content = JSON.stringify({ answer: `(Fake buddy, ${focus}.) Look at what the leaf takes in from the air.`, refused: false, groundedIn: [lesson], nextStep: "Try the next practice question." });
      } else {
        const found = text.match(/as JSON: (\{"misconceptions":.*?\})\n/);
        content = JSON.stringify(fakeBank(found ? JSON.parse(found[1]).misconceptions : []));
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 0, completion_tokens: 0 } }));
    });
  }).listen(54998, "127.0.0.1");
}
// DEMO_DEV=1: a dev server in its own build folder (.next-dev), for design work while another server serves .next.
const dev = process.env.DEMO_DEV === "1";
const app = spawn(process.execPath, [REPO + "\\node_modules\\next\\dist\\bin\\next", ...(dev ? ["dev", "--webpack"] : ["start"]), "-p", "3100", "-H", "127.0.0.1"], {
  cwd: REPO, stdio: "inherit",
  env: {
    ...process.env, ...(dev ? { NEXT_DIST_DIR: ".next-dev" } : {}), SUPABASE_ENV: "local", LOCAL_SUPABASE_URL: "http://127.0.0.1:54999", LOCAL_SUPABASE_ANON_KEY: "demo-anon-key", LOCAL_SUPABASE_SERVICE_ROLE_KEY: "demo-service-key",
    CLOUD_SUPABASE_URL: "http://127.0.0.1:9", CLOUD_SUPABASE_ANON_KEY: "x", CLOUD_SUPABASE_SERVICE_ROLE_KEY: "x",
    ...(fakeAi
      ? {
        AI_PROVIDER: "openai", AI_API_KEY: "fake-local", AI_MODEL: "fake-local-model", AI_BASE_URL: "http://127.0.0.1:54998",
        // The same values for the aliases, so nothing from an env file can point elsewhere.
        OPENAI_API_KEY: "fake-local", OPENAI_MODEL: "fake-local-model", OPENAI_BASE_URL: "http://127.0.0.1:54998",
      }
      : { AI_PROVIDER: "mock", AI_API_KEY: "disabled", AI_BASE_URL: "http://127.0.0.1:9" }),
    NEXT_TELEMETRY_DISABLED: "1",
    // This production build runs on 127.0.0.1 on purpose; allow email links to it (src/lib/server/site-url.ts).
    NABTA_ALLOW_LOCAL_LINKS: "1",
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
