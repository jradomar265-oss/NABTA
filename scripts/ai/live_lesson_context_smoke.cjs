/* eslint-disable @typescript-eslint/no-require-imports -- Node script loads the compiled CommonJS build */
/**
 * Bounded LIVE smoke test for the OpenAI lesson-context generator.
 *
 *   CONFIRM_LIVE_SPEND=1 node scripts/ai/live_lesson_context_smoke.cjs
 *
 * Guard rails:
 *   - refuses to run unless CONFIRM_LIVE_SPEND=1 (no accidental spend);
 *   - prints a cost estimate BEFORE the call and says it is an estimate;
 *   - makes at most ONE real HTTP request (any extra adapter attempt is blocked
 *     before it reaches the network);
 *   - never prints OPENAI_API_KEY (or the Authorization header);
 *   - no database access, no persistence, no writes of any kind.
 *
 * Pricing (optional): OPENAI_PRICE_INPUT_PER_M / OPENAI_PRICE_OUTPUT_PER_M
 * (USD per 1M tokens). When unset the estimate is reported as "not configured"
 * and the adapter reports tokens without a fabricated cost.
 *
 * Required env: AI_API_KEY (or legacy OPENAI_API_KEY), AI_MODEL (or legacy
 * OPENAI_MODEL), AI_BASE_URL optional. This is a guarded live test only.
 */
const path = require("node:path");

const BUILD = path.join(__dirname, "..", "..", ".check-build", "ai");
const key = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "";
const model = process.env.AI_MODEL || process.env.OPENAI_MODEL || "";

const safe = (value) => {
  const text = String(value === undefined || value === null ? value : value);
  return (key ? text.split(key).join("[redacted]") : text).slice(0, 600);
};
const fail = (message, code = 1) => {
  console.log(`SMOKE FAIL — ${safe(message)}`);
  process.exitCode = code;
};
const usd = (value) => `$${Number(value).toFixed(6)}`;

function priceFromEnv(name) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

// Fixed fixture: no student data, no answer keys, no identifiers.
const FIXTURE = {
  lessonId: "smoke-lesson-0001",
  title: "Food chains and energy transfer",
  grade: 6,
  subject: "Science",
  curriculum: "UAE MOE",
  learningObjectiveHint: "Explain how energy moves through a food chain",
  lessonContent:
    "A food chain shows how energy moves from one living thing to another. " +
    "Producers are organisms that make their own food using sunlight. " +
    "Consumers eat other organisms to get energy. " +
    "Decomposers break down dead matter and return nutrients to the soil. " +
    "Students often confuse producers with consumers.",
  objectives: [
    { id: "smoke-obj-1", statement: "Explain how energy moves from producers through consumers", skills: ["explaining"] },
    { id: "smoke-obj-2", statement: "Describe the role of decomposers in returning nutrients", skills: ["describing"] },
  ],
};

(async () => {
  console.log("=== NABTA — bounded live lesson-context smoke test ===");
  if (process.env.CONFIRM_LIVE_SPEND !== "1") {
    console.log("REFUSED: live API spend is not confirmed.");
    console.log("This script makes exactly one real OpenAI request and costs money.");
    console.log("Set CONFIRM_LIVE_SPEND=1 to allow it, e.g.:");
    console.log("  CONFIRM_LIVE_SPEND=1 node scripts/ai/live_lesson_context_smoke.cjs");
    process.exitCode = 1;
    return;
  }

  if (!key) return fail("AI_API_KEY (or legacy OPENAI_API_KEY) is not set");
  if (!model) return fail("AI_MODEL (or legacy OPENAI_MODEL) is not set");

  let modules;
  try {
    modules = {
      context: require(path.join(BUILD, "lesson-context.js")),
      openai: require(path.join(BUILD, "lesson-context-openai.js")),
    };
  } catch (error) {
    return fail(
      `compiled build missing — run "tsc -p scripts/ai/tsconfig.check.json" first (${safe(error && error.message)})`,
      2,
    );
  }
  if (
    typeof modules.openai.createOpenAILessonContextGenerator !== "function"
    || typeof modules.openai.resolveOpenAIConfig !== "function"
    || typeof modules.context.parseLessonContext !== "function"
  ) {
    return fail("the compiled build does not expose the OpenAI lesson-context adapter (upgrade not built?)", 2);
  }

  let config;
  try {
    config = modules.openai.resolveOpenAIConfig({ ...process.env, AI_PROVIDER: "openai" });
  } catch (error) {
    return fail(`adapter configuration rejected the environment: ${safe(error && error.message)}`);
  }

  const priceIn = priceFromEnv("OPENAI_PRICE_INPUT_PER_M") ?? (config.pricing ? config.pricing.inputPerMillionUsd : null);
  const priceOut = priceFromEnv("OPENAI_PRICE_OUTPUT_PER_M") ?? (config.pricing ? config.pricing.outputPerMillionUsd : null);
  const maxOutputTokens = Number.isInteger(config.maxOutputTokens) && config.maxOutputTokens > 0 ? config.maxOutputTokens : 1200;

  // Conservative pre-call estimate (no network): characters / 4 plus a prompt
  // envelope, and the adapter's configured bounded output cap.
  const estimatedInputTokens =
    Math.ceil(
      (FIXTURE.title.length + FIXTURE.learningObjectiveHint.length + FIXTURE.lessonContent.length +
        FIXTURE.objectives.map((objective) => objective.statement).join(" ").length) / 4,
    ) + 400;
  const estimateLine = priceIn !== null && priceOut !== null
    ? `${usd((estimatedInputTokens * priceIn) / 1e6 + (maxOutputTokens * priceOut) / 1e6)} (upper bound; estimate only)`
    : "not configured (set OPENAI_PRICE_INPUT_PER_M / OPENAI_PRICE_OUTPUT_PER_M)";

  console.log("provider:          openai (direct Responses API, no SDK)");
  console.log(`model:             ${safe(config.model || model)}`);
  console.log(`base URL:          ${safe((config.baseUrl || "").replace(/\/$/, ""))}`);
  console.log(`key:               present (hidden — never printed)`);
  console.log(`max_output_tokens: ${maxOutputTokens} (hard output bound)`);
  console.log(`timeout_ms:        ${safe(config.timeoutMs)}   max_attempts: ${safe(config.maxAttempts)}`);
  console.log(`ESTIMATE BEFORE CALL: ~${estimatedInputTokens} input tokens + up to ${maxOutputTokens} output tokens`);
  console.log(`estimated max cost: ${estimateLine}`);
  console.log("");

  let generator;
  try {
    generator = modules.openai.createOpenAILessonContextGenerator(config);
  } catch (error) {
    return fail(`adapter rejected its configuration: ${safe(error && error.message)}`);
  }

  // Guarantee at most one real request: the adapter's repair retry is blocked
  // before it can spend a second time.
  const realFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (url, init) => {
    requests += 1;
    if (requests > 1) {
      const blocked = new Error("SMOKE GUARD: a second OpenAI request was blocked to keep this run at one spend.");
      blocked.name = "SmokeRequestBlocked";
      throw blocked;
    }
    console.log(`request:           POST ${safe(url)} (exactly one allowed)`);
    return realFetch(url, init);
  };

  const started = Date.now();
  let generation;
  let thrown = null;
  try {
    generation = await generator.generate(FIXTURE);
  } catch (error) {
    thrown = error;
  } finally {
    globalThis.fetch = realFetch;
  }
  const wallMs = Date.now() - started;

  if (requests === 0) return fail("no HTTP request was attempted — check the adapter/configuration");
  if (thrown) {
    const blocked = thrown && thrown.name === "SmokeRequestBlocked";
    return fail(
      blocked
        ? "the adapter attempted a second request (blocked to prevent extra spend); the first request was already spent. " +
          safe(thrown.message)
        : `adapter error: ${safe(thrown && thrown.message)}`,
    );
  }
  if (requests !== 1) return fail(`expected exactly one request, observed ${requests}`);

  const run = generation && generation.run ? generation.run : {};
  const usage = run.usage || {};
  const inputTokens = usage.inputTokens ?? usage.input_tokens ?? usage.promptTokens;
  const outputTokens = usage.outputTokens ?? usage.output_tokens ?? usage.completionTokens;
  const totalTokens = usage.totalTokens ?? usage.total_tokens;
  const parse = modules.context.parseLessonContext(generation && generation.context);

  let costLine = "not configured (set OPENAI_PRICE_INPUT_PER_M / OPENAI_PRICE_OUTPUT_PER_M)";
  if (typeof usage.estimatedCostUsd === "number" && Number.isFinite(usage.estimatedCostUsd)) {
    costLine = `${usd(usage.estimatedCostUsd)} (adapter-reported)`;
  } else if (priceIn !== null && priceOut !== null && Number.isFinite(inputTokens) && Number.isFinite(outputTokens)) {
    costLine = `${usd((inputTokens * priceIn) / 1e6 + (outputTokens * priceOut) / 1e6)} (computed from reported usage)`;
  }

  console.log("");
  console.log("=== RESULT ===");
  console.log(`provider:          ${safe(run.provider || "unknown")}`);
  console.log(`model:             ${safe(run.model || "unknown")}`);
  console.log(`HTTP duration:     ${wallMs} ms (adapter run.durationMs: ${safe(run.durationMs)} ms)`);
  console.log(`attempts:          ${safe(run.attempts ?? "not reported")}`);
  console.log(`request id:        ${safe(run.requestId || "not reported")}`);
  console.log(`prompt version:    ${safe(run.promptVersion || "not reported")}`);
  console.log(`schema version:    ${safe(run.schemaVersion || "not reported")}`);
  console.log(`input tokens:      ${safe(inputTokens ?? "not reported")}`);
  console.log(`output tokens:     ${safe(outputTokens ?? "not reported")}`);
  console.log(`total tokens:      ${safe(totalTokens ?? "not reported")}`);
  console.log(`estimated USD:     ${costLine}`);
  console.log(`schema validation: ${parse.ok ? "PASS" : `FAIL (${safe(parse.reason)})`}`);
  console.log(`uncertainties:     ${generation && generation.context && Array.isArray(generation.context.uncertainties) ? generation.context.uncertainties.length : "n/a"}`);
  console.log("persisted:         NO — this script has no database access and wrote nothing");
  console.log(`requests made:     ${requests} (hard-capped at 1 real request)`);

  if (!parse.ok) {
    console.log("");
    return fail("the live response did not validate against the frozen lessonContextSchema");
  }
  console.log("");
  console.log("SMOKE PASS — one bounded live request, valid schema, nothing persisted.");
})().catch((error) =>
  fail(`unexpected failure: ${safe(error && error.stack ? error.stack.split("\n").slice(0, 2).join(" | ") : error)}`),
);
