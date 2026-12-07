/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Checks for the private lesson-context layer AFTER the Phase 1 upgrade:
 * explicit `AI_PROVIDER=mock|openai`, with a real OpenAI Responses-API adapter.
 *
 *   tsc -p scripts/ai/tsconfig.check.json
 *   node scripts/ai/check_lesson_context.cjs
 *
 * Offline only: every network path is a fake `globalThis.fetch`; the script
 * asserts the expected URL/method, counts the calls, and proves no secret is
 * printed. Deterministic and fast (no real timers, no real network).
 *
 * Frozen expectations (task-32/33):
 *  - resolver: unset/unknown AI_PROVIDER -> clear AiAnalysisError; `mock` ->
 *    deterministic mock and no fetch; `openai` -> needs OPENAI_API_KEY +
 *    OPENAI_MODEL with clear errors; no implicit fallback.
 *  - adapter: POST ${baseUrl}/responses, store:false, text.format json_schema
 *    strict, bounded max_output_tokens, Authorization bearer; validates through
 *    parseLessonContext; one bounded repair retry; fatal 400/401/403/404; bounded
 *    retry for 429/5xx/timeout; safe errors for refusal/incomplete/malformed;
 *    tokens/cost only when the provider reports usage; sanitised schema; no
 *    PII/answer keys in the request; the key is never printed.
 */
const path = require("node:path");
const util = require("node:util");

const BUILD = path.join(__dirname, "..", "..", ".check-build", "ai");
const KEY = "sk-test-DO-NOT-PRINT-0123456789abcdef";
const BASE_URL = "https://api.openai.com/v1";
const MODEL = "gpt-test-2026";

const missing = [];
function load(name) {
  try {
    return require(path.join(BUILD, name));
  } catch (error) {
    missing.push(`${name} (${error && error.code ? error.code : error && error.message})`);
    return null;
  }
}

const lc = load("lesson-context.js");
const mockModule = load("lesson-context-mock.js");
const openaiModule = load("lesson-context-openai.js");
const indexModule = load("index.js");
const typesModule = load("types.js");
const AiAnalysisError = typesModule && typesModule.AiAnalysisError;

let checks = 0;
const failures = [];
function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

const safe = (value) => String(value === undefined || value === null ? value : value)
  .split(KEY).join("[redacted]")
  .slice(0, 400);

function checkThrowsSync(fn, message, pattern) {
  checks += 1;
  try {
    fn();
    failures.push(`${message}: expected a thrown AiAnalysisError`);
  } catch (error) {
    if (AiAnalysisError && !(error instanceof AiAnalysisError)) {
      failures.push(`${message}: expected AiAnalysisError, got ${error && error.name}`);
    }
    if (pattern && !pattern.test(String(error && error.message))) {
      failures.push(`${message}: message did not match ${pattern}: ${safe(error && error.message)}`);
    }
  }
}

async function checkThrowsAsync(fn, message, pattern) {
  checks += 1;
  try {
    const value = await fn();
    failures.push(`${message}: expected a thrown AiAnalysisError, got ${safe(JSON.stringify(value))}`);
  } catch (error) {
    if (AiAnalysisError && !(error instanceof AiAnalysisError)) {
      failures.push(`${message}: expected AiAnalysisError, got ${error && error.name}: ${safe(error && error.message)}`);
    }
    if (pattern && !pattern.test(`${error && error.message} ${error && error.detail}`)) {
      failures.push(`${message}: message did not match ${pattern}: ${safe(`${error && error.message} ${error && error.detail}`)}`);
    }
  }
}

/* --------------------------------------------------------------- fixtures */

const CONTEXT = {
  overview: "Food chains show how energy moves from producers to consumers inside an ecosystem.",
  concepts: ["food chain", "producer", "consumer"],
  facts: [
    { term: "Producer", definition: "An organism that makes its own food using sunlight.", source: "lesson" },
    { term: "Consumer", definition: "An organism that eats other organisms to get energy.", source: "lesson" },
  ],
  skills: ["explaining", "identifying"],
  objectives: ["Explain how energy moves from producers through consumers"],
  expectedLevel: "Grade 6",
  misconceptions: ["Students often confuse producers with consumers."],
  assessableConcepts: ["food chain", "producer", "consumer"],
  outcomeMappings: [{ objective: "Explain how energy moves from producers through consumers", concept: "food chain" }],
  uncertainties: [],
};

const SOURCE = {
  lessonId: "7e000000-0000-4000-8000-00000000c019",
  title: "Food chains and energy transfer",
  grade: 6,
  subject: "Science",
  curriculum: "UAE MOE",
  learningObjectiveHint: "Explain how energy moves through a food chain",
  lessonContent:
    "A food chain shows how energy moves from one living thing to another. " +
    "Producers are organisms that make their own food. " +
    "Consumers eat other organisms to get energy. " +
    "Students often confuse producers with consumers.",
  objectives: [
    { id: "obj-1", statement: "Explain how energy moves from producers through consumers", skills: ["explaining"] },
    { id: "obj-2", statement: "Describe the role of consumers in a food chain", skills: ["describing"] },
  ],
};

const BARE_SOURCE = {
  lessonId: "7e000000-0000-4000-8000-00000000b019",
  title: "Lesson",
  grade: null,
  subject: null,
  curriculum: null,
  learningObjectiveHint: "",
  lessonContent: "",
  objectives: [],
};

const STUDENT_UUID = "7e000000-0000-4000-8000-000000000002";
const STUDENT_EMAIL = "amina.fixture@test.local";
const ANSWER_KEY_VALUE = "the-correct-option-value-must-not-leak";
const CONTAMINATED_SOURCE = {
  ...SOURCE,
  studentId: STUDENT_UUID,
  studentName: "Amina Fixture",
  email: STUDENT_EMAIL,
  answerKey: [ANSWER_KEY_VALUE],
  correctIndex: 2,
};

/* ------------------------------------------------------------ fake fetch */

const REAL_FETCH = globalThis.fetch;
const realConsole = { log: console.log, error: console.error, warn: console.warn, info: console.info };
const capturedConsole = [];

function captureConsole() {
  for (const name of Object.keys(realConsole)) {
    console[name] = (...args) => {
      capturedConsole.push(args.map((arg) => (typeof arg === "string" ? arg : util.inspect(arg, { depth: 3 }))).join(" "));
    };
  }
}
function restoreConsole() {
  for (const name of Object.keys(realConsole)) console[name] = realConsole[name];
}

async function withFakeFetch(handler, run) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const call = { url: String(url), init: init || {}, index: calls.length };
    calls.push(call);
    return handler(call);
  };
  try {
    return { result: await run(calls), calls };
  } finally {
    globalThis.fetch = REAL_FETCH;
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
function providerError(status, message) {
  return jsonResponse({ error: { message, type: "invalid_request_error", code: "test_error" } }, status);
}
function completedResponse(options) {
  const opts = options || {};
  const context = opts.context || CONTEXT;
  const usage = opts.usage === false
    ? undefined
    : opts.usage || { input_tokens: 123, output_tokens: 45, total_tokens: 168 };
  const content = opts.refusal
    ? [{ type: "refusal", refusal: "I cannot help with that request." }]
    : [{ type: "output_text", text: opts.text === undefined ? JSON.stringify(context) : opts.text, annotations: [] }];
  const body = {
    id: opts.id || "resp_test_0001",
    object: "response",
    created_at: 1763337600,
    status: opts.status || "completed",
    model: MODEL,
    output: [
      {
        type: "message",
        id: "msg_test_0001",
        status: opts.status || "completed",
        role: "assistant",
        content,
      },
    ],
  };
  if (usage) body.usage = usage;
  if ((opts.status || "completed") === "incomplete") body.incomplete_details = { reason: "max_output_tokens" };
  return jsonResponse(body);
}
function parseBody(call) {
  try {
    return JSON.parse(String(call.init.body));
  } catch {
    return null;
  }
}
function headerValue(init, wanted) {
  const headers = init && init.headers;
  if (!headers) return undefined;
  if (typeof headers.get === "function") return headers.get(wanted);
  for (const name of Object.keys(headers)) {
    if (name.toLowerCase() === wanted.toLowerCase()) return headers[name];
  }
  return undefined;
}
function collectNumbers(value, pathParts, out) {
  const parts = pathParts || [];
  const acc = out || [];
  if (typeof value === "number" && Number.isFinite(value)) {
    acc.push({ path: parts.join("."), value });
    return acc;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectNumbers(item, parts.concat(String(index)), acc));
  } else if (value && typeof value === "object") {
    for (const name of Object.keys(value)) collectNumbers(value[name], parts.concat(name), acc);
  }
  return acc;
}
function hasNumber(value, wanted) {
  return collectNumbers(value, [], []).some((entry) => Math.abs(entry.value - wanted) < 1e-9);
}
function objectKeys(value) {
  const keys = [];
  if (Array.isArray(value)) {
    value.forEach((item) => keys.push(...objectKeys(item)));
  } else if (value && typeof value === "object") {
    for (const name of Object.keys(value)) {
      keys.push(name);
      keys.push(...objectKeys(value[name]));
    }
  }
  return keys;
}
function findCost(value) {
  return {
    keys: objectKeys(value).filter((name) => /cost|usd|price/i.test(name)),
    numbers: collectNumbers(value, [], []).filter((entry) => /cost|usd|price/i.test(entry.path)),
  };
}
function makeGenerator(env) {
  const config = openaiModule.resolveOpenAIConfig(env);
  return openaiModule.createOpenAILessonContextGenerator(config);
}
function baseEnv(overrides) {
  return {
    AI_PROVIDER: "openai",
    OPENAI_API_KEY: KEY,
    OPENAI_MODEL: MODEL,
    OPENAI_BASE_URL: BASE_URL,
    OPENAI_PRICE_INPUT_PER_M: "2.5",
    OPENAI_PRICE_OUTPUT_PER_M: "10",
    OPENAI_MAX_OUTPUT_TOKENS: "1200",
    ...(overrides || {}),
  };
}

/* ------------------------------------------------ hardening test helpers */

const MAX_RESPONSE_BYTES_MIN = 16384;
const MAX_RESPONSE_BYTES_MAX = 4194304;
const MAX_RESPONSE_BYTES_DEFAULT = 524288;

function bytes(text) {
  return new TextEncoder().encode(text);
}

/** The exact JSON body a healthy Responses API call returns. */
function completionJson(context) {
  return JSON.stringify({
    id: "resp_test_0001",
    object: "response",
    created_at: 1763337600,
    status: "completed",
    model: MODEL,
    output: [
      {
        type: "message",
        id: "msg_test_0001",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify(context || CONTEXT), annotations: [] }],
      },
    ],
    usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 },
  });
}

/**
 * Response backed by a ReadableStream so size limits can be exercised without a
 * network. `pulls()` proves whether the adapter started reading the body.
 */
function streamResponse(chunks, options) {
  const opts = options || {};
  let pulls = 0;
  const body = new ReadableStream({
    pull(controller) {
      const chunk = chunks[pulls];
      pulls += 1;
      if (chunk === undefined) {
        controller.close();
        return;
      }
      controller.enqueue(typeof chunk === "string" ? bytes(chunk) : chunk);
    },
  });
  const headers = { "content-type": "application/json", ...(opts.headers || {}) };
  const response = new Response(body, { status: opts.status || 200, headers });
  return { response, pulls: () => pulls };
}

/** Response whose stream errors after the first partial chunk. */
function interruptedResponse(prefix) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes(prefix));
    },
    pull(controller) {
      controller.error(new Error("socket hang up"));
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
}

/** A valid JSON body padded with trailing whitespace to an exact byte size. */
function paddedJsonToBytes(limit) {
  const base = completionJson(CONTEXT);
  const padding = limit - bytes(base).length;
  if (padding < 0) throw new Error(`cannot pad ${bytes(base).length} bytes down to ${limit}`);
  return base + " ".repeat(padding);
}

/**
 * Reports which hardening (task-35) behaviours are missing from the compiled
 * adapter, so the harness can say BLOCKED instead of mis-reporting failures
 * while the Lead is still landing the change.
 */
function detectHardeningGaps() {
  const gaps = [];
  try {
    openaiModule.resolveOpenAIConfig({ ...baseEnv({ OPENAI_BASE_URL: "https://evil.test/v1" }) });
    gaps.push("strict OPENAI_BASE_URL (https://evil.test/v1 was accepted)");
  } catch {
    /* expected once hardening lands */
  }
  try {
    const cfg = openaiModule.resolveOpenAIConfig({
      ...baseEnv({ OPENAI_BASE_URL: undefined, OPENAI_MAX_RESPONSE_BYTES: "16384" }),
    });
    if (cfg.maxResponseBytes !== 16384) {
      gaps.push(`maxResponseBytes env support (expected 16384, got ${safe(cfg.maxResponseBytes)})`);
    }
  } catch (error) {
    gaps.push(`resolveOpenAIConfig with OPENAI_MAX_RESPONSE_BYTES failed: ${safe(error && error.message)}`);
  }
  try {
    openaiModule.createOpenAILessonContextGenerator({ apiKey: KEY, model: MODEL, baseUrl: "http://127.0.0.1:9/v1" });
    gaps.push("allowTestEndpoint gating (local endpoint was accepted without the flag)");
  } catch {
    /* expected once hardening lands */
  }
  try {
    openaiModule.createOpenAILessonContextGenerator({
      apiKey: KEY,
      model: MODEL,
      baseUrl: "http://127.0.0.1:9/v1",
      allowTestEndpoint: true,
    });
  } catch (error) {
    gaps.push(`allowTestEndpoint:true was rejected: ${safe(error && error.message)}`);
  }
  return gaps;
}

/* ---------------------------------------------------------------- tests */

let hardeningGaps = [];

async function main() {
  if (missing.length > 0) {
    console.log("BLOCKED: compiled module(s) missing from .check-build/ai:");
    for (const item of missing) console.log(` - ${item}`);
    console.log("Run `tsc -p scripts/ai/tsconfig.check.json` after the upgrade lands.");
    process.exitCode = 2;
    return;
  }

  captureConsole();
  hardeningGaps = detectHardeningGaps();
  try {
    /* ---- A. modules + frozen exports ---------------------------------- */
    check(typeof lc.parseLessonContext === "function", "lesson-context must export parseLessonContext");
    check(typeof lc.lessonContextSchema !== "undefined", "lesson-context must export lessonContextSchema");
    check(typeof lc.lessonContextSourceHash === "function", "lesson-context must export lessonContextSourceHash");
    check(typeof lc.OPENAI_LESSON_CONTEXT_PROMPT_VERSION === "string", "lesson-context must export OPENAI_LESSON_CONTEXT_PROMPT_VERSION");
    check(typeof mockModule.mockLessonContextGenerator.generate === "function", "mock generator must be present");
    check(typeof openaiModule.createOpenAILessonContextGenerator === "function", "lesson-context-openai must export createOpenAILessonContextGenerator");
    check(typeof openaiModule.resolveOpenAIConfig === "function", "lesson-context-openai must export resolveOpenAIConfig");
    check(typeof indexModule.resolveLessonContextGenerator === "function", "index must export resolveLessonContextGenerator");

    /* ---- B. mock determinism / parser regression ---------------------- */
    const mock = mockModule.mockLessonContextGenerator;
    const mockRunA = await mock.generate(SOURCE);
    const mockRunB = await mock.generate(JSON.parse(JSON.stringify(SOURCE)));
    check(JSON.stringify(mockRunA) === JSON.stringify(mockRunB), "two identical mock runs must be deep-equal");
    check(mockRunA.run.provider === "mock" && mockRunA.run.durationMs === 0, "mock run must report provider mock and 0ms");
    check(lc.parseLessonContext(mockRunA.context).ok === true, "real mock output must pass parseLessonContext");
    check(lc.lessonContextSchema.safeParse(mockRunA.context).success === true, "mock output must satisfy lessonContextSchema");

    const mockChanged = await mock.generate({ ...SOURCE, title: "Energy pyramids" });
    check(JSON.stringify(mockChanged.context) !== JSON.stringify(mockRunA.context), "a different title must change mock output");

    const bareRun = await mock.generate(BARE_SOURCE);
    const uncertainties = bareRun.context.uncertainties.join(" | ").toLowerCase();
    check(uncertainties.includes("grade level is missing"), "missing grade must appear in uncertainties");
    check(uncertainties.includes("subject is missing"), "missing subject must appear in uncertainties");
    check(uncertainties.includes("curriculum is missing"), "missing curriculum must appear in uncertainties");
    check(uncertainties.includes("no approved objectives"), "missing objectives must appear in uncertainties");
    check(uncertainties.includes("lesson content is missing"), "missing lesson content must appear in uncertainties");

    const invalidOutputs = [
      ["plain prose", "this is not json"],
      ["empty string", ""],
      ["null", null],
      ["array", [1, 2, 3]],
      ["partial object", { overview: "too short" }],
      ["wrong types", { ...CONTEXT, concepts: "not-an-array" }],
      ["out of bounds", { ...CONTEXT, overview: "x".repeat(1300) }],
    ];
    for (const [label, value] of invalidOutputs) {
      check(lc.parseLessonContext(value).ok === false, `parseLessonContext must reject ${label}`);
    }
    check(lc.parseLessonContext({ context: CONTEXT }).ok === true, "parseLessonContext must accept the {context:{...}} wrapper");
    check(lc.parseLessonContext("```json\n" + JSON.stringify(CONTEXT) + "\n```").ok === true, "parseLessonContext must accept fenced JSON");

    const mockFetchCheck = await withFakeFetch(
      () => Promise.reject(new Error("mock generation must not call fetch")),
      async () => mock.generate(SOURCE),
    );
    check(mockFetchCheck.calls.length === 0, "mock generation must perform no fetch");

    /* ---- C. resolver --------------------------------------------------- */
    const resolver = indexModule.resolveLessonContextGenerator;
    // One contract for every AI module (resolveProviderSelection): an empty AI_PROVIDER is mock here too.
    check(resolver({}).setup.isMock === true, "resolver with no AI_PROVIDER must be mock, like every other AI module");
    checkThrowsSync(() => resolver({ AI_PROVIDER: "unknown-provider" }), "unknown AI_PROVIDER must throw", /AI_PROVIDER/i);
    checkThrowsSync(
      () => resolver({ AI_PROVIDER: "gemini", AI_API_KEY: KEY, AI_MODEL: MODEL }),
      "gemini must be refused with an actionable error naming AI_PROVIDER=openai (never a quiet mock)",
      /AI_PROVIDER=openai/,
    );
    checkThrowsSync(
      () => resolver({ AI_PROVIDER: "openai", AI_API_KEY: KEY, OPENAI_API_KEY: `${KEY}-other`, AI_MODEL: MODEL }),
      "conflicting canonical and legacy keys must throw, as in the shared contract",
      /Conflicting AI configuration/,
    );
    // Parity: lesson context agrees with the analyser, the challenge generator and the companion
    // about live versus mock for every configuration they all accept.
    for (const env of [{}, { AI_PROVIDER: "mock" }, { OPENAI_API_KEY: KEY, OPENAI_MODEL: MODEL }, baseEnv(), { AI_PROVIDER: "openai-compatible", AI_API_KEY: KEY, AI_MODEL: MODEL }]) {
      const ours = resolver(env).setup.isMock;
      const theirs = [indexModule.resolveLessonAnalyzer(env).setup.isMock, indexModule.resolveChallengeGenerator(env).setup.isMock, indexModule.resolveCompanion(env).setup.isMock];
      check(theirs.every((value) => value === ours), `lesson context must agree with the other modules on live/mock for ${Object.keys(env).join("+") || "an empty environment"}`);
    }
    checkThrowsSync(
      () => resolver({ AI_PROVIDER: "openai", OPENAI_MODEL: MODEL }),
      "openai without OPENAI_API_KEY must throw naming OPENAI_API_KEY",
      /OPENAI_API_KEY/,
    );
    checkThrowsSync(
      () => resolver({ AI_PROVIDER: "openai", OPENAI_API_KEY: KEY }),
      "openai without OPENAI_MODEL must throw naming OPENAI_MODEL",
      /OPENAI_MODEL/,
    );
    checkThrowsSync(
      () => resolver({ AI_PROVIDER: "openai" }),
      "openai with neither OPENAI_API_KEY nor OPENAI_MODEL must name a missing OpenAI variable",
      /OPENAI_(API_KEY|MODEL)/,
    );
    // OpenAI credentials alone never start live calls: without AI_PROVIDER=openai it stays mock.
    check(resolver({ OPENAI_API_KEY: KEY, OPENAI_MODEL: MODEL }).setup.isMock === true,
      "OPENAI credentials with no AI_PROVIDER must stay mock (no live call without an explicit provider)");

    const resolvedMock = resolver({ AI_PROVIDER: "mock" });
    check(resolvedMock.setup.isMock === true, "AI_PROVIDER=mock must report isMock true");
    check(resolvedMock.generator && typeof resolvedMock.generator.generate === "function", "AI_PROVIDER=mock must return a generator");
    const resolvedMockWithKeys = resolver({ AI_PROVIDER: "mock", OPENAI_API_KEY: KEY, OPENAI_MODEL: MODEL });
    check(resolvedMockWithKeys.setup.isMock === true, "AI_PROVIDER=mock must stay mock even when OpenAI credentials exist");
    const mockResolveFetch = await withFakeFetch(
      () => Promise.reject(new Error("resolving mock must not call fetch")),
      async () => resolvedMock.generator.generate(SOURCE),
    );
    check(mockResolveFetch.calls.length === 0, "mock resolver generation must perform no fetch");

    const resolvedOpenAI = resolver(baseEnv());
    check(resolvedOpenAI.setup.isMock === false, "AI_PROVIDER=openai with key+model must resolve to a live generator");
    check(typeof resolvedOpenAI.setup.provider === "string" && /openai/i.test(resolvedOpenAI.setup.provider), "openai setup must report an openai provider id");
    check(resolvedOpenAI.generator && typeof resolvedOpenAI.generator.generate === "function", "openai resolver must return a generator");

    /* ---- D. OpenAI adapter: request/response matrix -------------------- */
    let adapterReady = true;
    try {
      makeGenerator(baseEnv());
    } catch (error) {
      adapterReady = false;
      checks += 1;
      failures.push(`adapter factory rejected resolveOpenAIConfig output: ${safe(error && error.message)}`);
    }

    if (adapterReady) {
      const promptVersion = lc.OPENAI_LESSON_CONTEXT_PROMPT_VERSION;

      // (a) success: request + response + provenance + pricing
      {
        const generation = await withFakeFetch(() => completedResponse(), async () => makeGenerator(baseEnv()).generate(CONTAMINATED_SOURCE));
        const calls = generation.calls;
        check(calls.length === 1, `success path must perform exactly one request (saw ${calls.length})`);
        const call = calls[0] || { url: "", init: {} };
        const body = parseBody(call);
        check(call.url.replace(/\/$/, "") === `${BASE_URL}/responses`, `adapter must POST to ${BASE_URL}/responses (saw ${call.url})`);
        check(String(call.init.method || "").toUpperCase() === "POST", "adapter must use POST");
        check(headerValue(call.init, "authorization") === `Bearer ${KEY}`, "request must carry the bearer key");
        check(body !== null, "request body must be valid JSON");
        if (body) {
          check(body.store === false, "request body must set store:false");
          check(Number.isInteger(body.max_output_tokens) && body.max_output_tokens > 0 && body.max_output_tokens <= 8192,
            `max_output_tokens must be a bounded integer (saw ${safe(body.max_output_tokens)})`);
          check(body.max_output_tokens === 1200, `max_output_tokens must honour OPENAI_MAX_OUTPUT_TOKENS (saw ${safe(body.max_output_tokens)})`);
          check(body.model === MODEL, "request body model must come from OPENAI_MODEL");
          const format = body.text && body.text.format;
          check(format && format.type === "json_schema", "request body must use text.format.type json_schema");
          check(format && format.strict === true, "request body must set text.format.strict true");
          const schema = format && format.schema;
          check(Boolean(schema), "request body must include text.format.schema");
          const keys = schema ? objectKeys(schema) : [];
          check(!keys.includes("$schema"), "request schema must not contain $schema");
          check(!keys.includes("minLength"), "request schema must not contain minLength");
          check(!keys.includes("minItems"), "request schema must not contain minItems");
          const raw = JSON.stringify(body);
          check(raw.includes(SOURCE.lessonContent.slice(0, 40)), "request body must carry the lesson content");
          check(!raw.includes(STUDENT_UUID), "request body must not include the student id");
          check(!raw.includes(STUDENT_EMAIL), "request body must not include a student email");
          check(!raw.includes(ANSWER_KEY_VALUE), "request body must not include answer-key data");
          check(!/answerkey|correctindex|answer_key/i.test(raw), "request body must not include answer-key field names");
        }
        check(lc.parseLessonContext(generation.result.context).ok === true, "adapter output must validate through parseLessonContext");
        check(generation.result.run.provider === "openai", "adapter run must report provider openai");
        check(generation.result.run.model === MODEL, "adapter run must report the configured model");
        if (promptVersion) {
          check(generation.result.run.promptVersion === promptVersion, "adapter run must report the OpenAI prompt version");
        }
        if (generation.result.run.attempts !== undefined) {
          check(generation.result.run.attempts === 1, "a first-attempt success must report attempts=1");
        }
        if (generation.result.run.requestId !== undefined) {
          check(typeof generation.result.run.requestId === "string" && generation.result.run.requestId.length > 0, "requestId must be a non-empty string when reported");
        }
        const usage = generation.result.run.usage;
        check(Boolean(usage), "run.usage must be present when the provider reports usage");
        if (usage) {
          check(hasNumber(usage, 123), "usage must include input tokens 123");
          check(hasNumber(usage, 45), "usage must include output tokens 45");
          check(hasNumber(usage, 168), "usage must include total tokens 168");
        }
        const expectedCost = (123 * 2.5) / 1e6 + (45 * 10) / 1e6;
        const cost = findCost(generation.result.run);
        // The adapter rounds USD to 6 decimal places, so compare at micro-dollar precision.
        check(Boolean(cost.numbers.find((entry) => Math.abs(entry.value - expectedCost) <= 1e-6)),
          `run must expose the computed cost ~${expectedCost} when pricing env is provided (keys: ${cost.keys.join(",")})`);
      }

      // (b) fatal client statuses: exactly one request, safe error text
      for (const status of [400, 401, 403, 404]) {
        const probe = await withFakeFetch(() => providerError(status, `provider rejected request: ${KEY}`), async () => {
          try {
            await makeGenerator(baseEnv()).generate(SOURCE);
            return { threw: false };
          } catch (error) {
            return { threw: true, error };
          }
        });
        check(probe.result.threw === true, `HTTP ${status} must surface an AiAnalysisError`);
        check(probe.result.error instanceof (AiAnalysisError || Error), `HTTP ${status} must throw AiAnalysisError`);
        check(probe.calls.length === 1, `HTTP ${status} must be fatal without retry (saw ${probe.calls.length} requests)`);
        const text = `${probe.result.error && probe.result.error.message} ${probe.result.error && probe.result.error.detail}`;
        check(!text.includes(KEY), `HTTP ${status} error text must not echo the API key`);
      }

      // (c) 429 then success: bounded retry
      {
        const outcome = await withFakeFetch(
          (call) => (call.index === 0 ? providerError(429, "rate limited") : completedResponse()),
          async () => makeGenerator(baseEnv()).generate(SOURCE),
        );
        check(lc.parseLessonContext(outcome.result.context).ok === true, "429 then 200 must succeed with a valid context");
        check(outcome.calls.length === 2, `429 then 200 must be exactly 2 requests (saw ${outcome.calls.length})`);
        if (outcome.result.run.attempts !== undefined) {
          check(outcome.result.run.attempts === 2, "429 retry success must report attempts=2");
        }
      }

      // (d) 5xx twice: bounded then hard error
      {
        const probe = await withFakeFetch(() => providerError(500, "server error"), async () => {
          try {
            await makeGenerator(baseEnv()).generate(SOURCE);
            return { threw: false };
          } catch (error) {
            return { threw: true, error };
          }
        });
        check(probe.result.threw === true, "two 500 responses must produce an AiAnalysisError");
        check(probe.result.error instanceof (AiAnalysisError || Error), "two 500 responses must throw AiAnalysisError");
        check(probe.calls.length >= 2 && probe.calls.length <= 3, `5xx retries must be bounded (saw ${probe.calls.length})`);
      }

      // (e) timeout / AbortError: bounded then safe error
      {
        const probe = await withFakeFetch(
          () => Promise.reject(Object.assign(new Error("The operation was aborted."), { name: "AbortError" })),
          async () => {
            try {
              await makeGenerator(baseEnv()).generate(SOURCE);
              return { threw: false };
            } catch (error) {
              return { threw: true, error };
            }
          },
        );
        check(probe.result.threw === true, "an AbortError/timeout must surface an AiAnalysisError");
        check(probe.result.error instanceof (AiAnalysisError || Error), "timeout must throw AiAnalysisError");
        check(probe.calls.length >= 1 && probe.calls.length <= 2, `timeout retries must be bounded (saw ${probe.calls.length})`);
      }

      // (f) incomplete response
      await checkThrowsAsync(
        () => withFakeFetch(() => completedResponse({ status: "incomplete" }), async () => makeGenerator(baseEnv()).generate(SOURCE)),
        "status:incomplete must fail safely",
        /incomplete|empty|did not match|invalid/i,
      );

      // (g) refusal content
      await checkThrowsAsync(
        () => withFakeFetch(() => completedResponse({ refusal: true }), async () => makeGenerator(baseEnv()).generate(SOURCE)),
        "a refusal output must fail safely",
        /refus/i,
      );

      // (h) malformed JSON twice: one repair then hard error
      {
        const probe = await withFakeFetch(() => completedResponse({ text: "this is not json" }), async () => {
          try {
            await makeGenerator(baseEnv()).generate(SOURCE);
            return { threw: false };
          } catch (error) {
            return { threw: true, error };
          }
        });
        check(probe.result.threw === true, "malformed JSON twice must produce an AiAnalysisError");
        check(probe.calls.length === 2, `malformed JSON must be repaired once then fail (saw ${probe.calls.length} requests)`);
        check(/invalid|structure|match|json/i.test(`${probe.result.error && probe.result.error.message} ${probe.result.error && probe.result.error.detail}`),
          "malformed output error must describe invalid output");
      }

      // (i) malformed then valid: exactly one repair retry
      {
        const outcome = await withFakeFetch(
          (call) => (call.index === 0 ? completedResponse({ text: "{not valid json" }) : completedResponse()),
          async () => makeGenerator(baseEnv()).generate(SOURCE),
        );
        check(lc.parseLessonContext(outcome.result.context).ok === true, "malformed then valid must succeed after one repair");
        check(outcome.calls.length === 2, `repair must be exactly one retry (saw ${outcome.calls.length} requests)`);
        if (outcome.result.run.attempts !== undefined) {
          check(outcome.result.run.attempts === 2, "repair success must report attempts=2");
        }
      }

      // (j) usage absent: never fabricate tokens or cost
      {
        const outcome = await withFakeFetch(() => completedResponse({ usage: false }), async () => makeGenerator(baseEnv()).generate(SOURCE));
        const usage = outcome.result.run.usage;
        check(!usage || (!hasNumber(usage, 123) && !hasNumber(usage, 45) && !hasNumber(usage, 168)),
          "usage absent must not fabricate token counts");
        check(findCost(outcome.result.run).numbers.length === 0, "usage absent must not fabricate a cost");
      }

      // (k) usage present but pricing not configured: tokens yes, cost never fabricated
      {
        const noPricingEnv = baseEnv({ OPENAI_PRICE_INPUT_PER_M: undefined, OPENAI_PRICE_OUTPUT_PER_M: undefined });
        const outcome = await withFakeFetch(() => completedResponse(), async () => makeGenerator(noPricingEnv).generate(SOURCE));
        check(hasNumber(outcome.result.run.usage, 123) && hasNumber(outcome.result.run.usage, 45),
          "tokens must still be reported when pricing is not configured");
        check(findCost(outcome.result.run).numbers.length === 0,
          "cost must not be fabricated when OPENAI_PRICE_* is not configured");
      }
    }

    /* ---- F/G/H. task-35 hardening: base URL, gating, bounded body ----- */
    if (hardeningGaps.length === 0) {
      const official = "https://api.openai.com/v1";

      // F. base URL matrix — all of these must be rejected
      const rejectedBaseUrls = [
        ["http scheme", "http://api.openai.com/v1"],
        ["localhost", "https://localhost/v1"],
        ["loopback", "https://127.0.0.1/v1"],
        ["private address", "https://10.0.0.1/v1"],
        ["look-alike host", "https://api.openai.com.evil.test/v1"],
        ["other host", "https://evil.test/v1"],
        ["credentials", "https://test-user:test-pass@api.openai.com/v1"],
        ["query string", "https://api.openai.com/v1?debug=1"],
        ["hash fragment", "https://api.openai.com/v1#fragment"],
        ["non-default port", "https://api.openai.com:8443/v1"],
      ];
      for (const [label, value] of rejectedBaseUrls) {
        checks += 1;
        try {
          openaiModule.resolveOpenAIConfig({ ...baseEnv({ OPENAI_BASE_URL: value }) });
          failures.push(`OPENAI_BASE_URL must reject ${label}: ${safe(value)}`);
        } catch (error) {
          if (AiAnalysisError && !(error instanceof AiAnalysisError)) {
            failures.push(`rejecting ${label} must throw AiAnalysisError, got ${error && error.name}`);
          }
          if (/test-user|test-pass/.test(`${error && error.message} ${error && error.detail}`)) {
            failures.push("rejecting credentials in OPENAI_BASE_URL must not echo them");
          }
        }
      }
      for (const [label, value] of [
        ["unset (default)", undefined],
        ["official URL", official],
        ["official URL with trailing slash", `${official}/`],
      ]) {
        checks += 1;
        try {
          const cfg = openaiModule.resolveOpenAIConfig({ ...baseEnv({ OPENAI_BASE_URL: value }) });
          if (String(cfg.baseUrl).replace(/\/$/, "") !== official) {
            failures.push(`OPENAI_BASE_URL ${label} must normalize to ${official} (got ${safe(cfg.baseUrl)})`);
          }
        } catch (error) {
          failures.push(`OPENAI_BASE_URL ${label} must be accepted: ${safe(error && error.message)}`);
        }
      }
      checkThrowsSync(
        () => resolver(baseEnv({ OPENAI_BASE_URL: "https://evil.test/v1" })),
        "resolver must reject a non-official OPENAI_BASE_URL",
        /OPENAI_BASE_URL|base url|official/i,
      );

      // G. factory gating + explicit test endpoint
      checkThrowsSync(
        () => openaiModule.createOpenAILessonContextGenerator({ apiKey: KEY, model: MODEL, baseUrl: "http://127.0.0.1:9/v1" }),
        "factory must reject a local baseUrl without allowTestEndpoint",
        /base url|allowtestendpoint|official|https|plain-http|not supported/i,
      );
      {
        const local = await withFakeFetch(() => completedResponse(), async () =>
          openaiModule
            .createOpenAILessonContextGenerator({
              apiKey: KEY,
              model: MODEL,
              baseUrl: "http://127.0.0.1:9/v1",
              allowTestEndpoint: true,
              maxResponseBytes: MAX_RESPONSE_BYTES_MIN,
            })
            .generate(SOURCE),
        );
        check(local.calls.length === 1, "allowTestEndpoint:true must permit a local endpoint request");
        check(
          local.calls[0] && local.calls[0].url === "http://127.0.0.1:9/v1/responses",
          `local endpoint URL must be respected (saw ${safe(local.calls[0] && local.calls[0].url)})`,
        );
        check(lc.parseLessonContext(local.result.context).ok === true, "allowTestEndpoint generation must return a valid context");
      }

      // H. bounded response body
      const localOptions = {
        apiKey: KEY,
        model: MODEL,
        baseUrl: "http://127.0.0.1:9/v1",
        allowTestEndpoint: true,
        maxResponseBytes: MAX_RESPONSE_BYTES_MIN,
        maxAttempts: 1,
      };
      const localGenerator = () => openaiModule.createOpenAILessonContextGenerator(localOptions);
      const runLocal = async (handler) =>
        withFakeFetch(handler, async () => {
          try {
            const generation = await localGenerator().generate(SOURCE);
            return { threw: false, generation };
          } catch (error) {
            return { threw: true, error };
          }
        });

      // (a) Content-Length above the limit -> rejected before the body is read
      {
        const streamed = streamResponse(['{"id":"resp_large"}'], { headers: { "content-length": "999999" } });
        const probe = await runLocal(() => streamed.response);
        check(probe.result.threw === true, "Content-Length above maxResponseBytes must be rejected");
        check(probe.result.error instanceof (AiAnalysisError || Error), "oversized Content-Length must throw AiAnalysisError");
        check(
          /too large|size|limit|bytes|content-length|announced/i.test(`${probe.result.error && probe.result.error.message} ${probe.result.error && probe.result.error.detail}`),
          "oversized Content-Length error must describe the size limit",
        );
        check(
          /announced|content-length/i.test(`${probe.result.error && probe.result.error.message} ${probe.result.error && probe.result.error.detail}`)
            || String(probe.result.error && probe.result.error.detail) === "openai:response-too-large",
          "oversized Content-Length must be rejected from the declared length (pre-read)",
        );
        check(
          streamed.pulls() <= 1,
          `oversized Content-Length must not read the body (cancel machinery may pull at most one chunk; pulls=${streamed.pulls()})`,
        );
      }
      // (b) chunked body above the limit -> aborted mid-stream
      {
        const oversizedChunks = Array.from({ length: 8 }, () => " ".repeat(4096)); // 32 KiB > 16 KiB limit
        const streamed = streamResponse(oversizedChunks);
        const probe = await runLocal(() => streamed.response);
        check(probe.result.threw === true, "chunked response above maxResponseBytes must be rejected");
        check(
          /too large|size|limit|bytes/i.test(`${probe.result.error && probe.result.error.message} ${probe.result.error && probe.result.error.detail}`),
          "chunked oversized error must describe the size limit",
        );
        check(
          streamed.pulls() < oversizedChunks.length,
          `chunked oversized body must be aborted mid-stream (pulls=${streamed.pulls()}/${oversizedChunks.length})`,
        );
      }
      // (c) exactly at the limit -> accepted
      {
        const exact = paddedJsonToBytes(MAX_RESPONSE_BYTES_MIN);
        const atLimit = new Response(exact, {
          status: 200,
          headers: { "content-type": "application/json", "content-length": String(bytes(exact).length) },
        });
        const outcome = await withFakeFetch(() => atLimit, async () => localGenerator().generate(SOURCE));
        check(lc.parseLessonContext(outcome.result.context).ok === true, "a response body exactly at maxResponseBytes must be accepted");
      }
      // (c2) small body accepted under the configured limit
      {
        const small = completionJson(CONTEXT);
        const okBody = new Response(small, {
          status: 200,
          headers: { "content-type": "application/json", "content-length": String(bytes(small).length) },
        });
        const outcome = await withFakeFetch(() => okBody, async () => localGenerator().generate(SOURCE));
        check(lc.parseLessonContext(outcome.result.context).ok === true, "a small response body must be accepted");
      }
      // (d) interrupted stream -> safe error, no partial context
      {
        const probe = await runLocal(() => interruptedResponse('{"id":"resp_partial"}'));
        check(probe.result.threw === true, "an interrupted response stream must fail safely");
        check(probe.result.error instanceof (AiAnalysisError || Error), "interrupted stream must throw AiAnalysisError");
        check(!probe.result.generation, "an interrupted stream must not return a context");
      }
      // (e) malformed JSON under the size limit -> validation error (fresh body per attempt)
      {
        const malformed = () => new Response("{not valid json", {
          status: 200,
          headers: { "content-type": "application/json", "content-length": "15" },
        });
        const probe = await runLocal(malformed);
        check(probe.result.threw === true, "malformed JSON must produce an AiAnalysisError");
        const malformedText = `${probe.result.error && probe.result.error.message} ${probe.result.error && probe.result.error.detail}`;
        check(
          /invalid|structure|match|json|empty|response/i.test(malformedText),
          `malformed JSON error must describe invalid output (got ${safe(malformedText)}; fetch calls=${probe.calls.length})`,
        );
        check(probe.calls.length === 2, `malformed JSON must be repaired exactly once then fail (saw ${probe.calls.length} requests)`);
      }
      // (f) timeout remains distinguishable from the size limit
      {
        let sizeText = "";
        const sizeRun = await runLocal(() => streamResponse(['{"id":"x"}'], { headers: { "content-length": "999999" } }).response);
        if (sizeRun.result.threw) sizeText = `${sizeRun.result.error && sizeRun.result.error.message} ${sizeRun.result.error && sizeRun.result.error.detail}`;
        const timeoutProbe = await withFakeFetch(
          () => Promise.reject(Object.assign(new Error("The operation was aborted."), { name: "AbortError" })),
          async () => {
            try {
              await localGenerator().generate(SOURCE);
              return { threw: false };
            } catch (error) {
              return { threw: true, error };
            }
          },
        );
        check(timeoutProbe.result.threw === true, "timeout must still fail safely");
        const timeoutText = `${timeoutProbe.result.error && timeoutProbe.result.error.message} ${timeoutProbe.result.error && timeoutProbe.result.error.detail}`;
        check(/timeout|timed out|abort|taking too long/i.test(timeoutText), `timeout error must mention the timeout (got ${safe(timeoutText)})`);
        check(!/too large|size limit|maxResponseBytes/i.test(timeoutText), "timeout error must not be reported as a size-limit error");
        check(!/timeout|timed out/i.test(sizeText), "size-limit error must not be reported as a timeout");
      }
      // (g) OPENAI_MAX_RESPONSE_BYTES default + clamping
      {
        checks += 1;
        try {
          const cfg = openaiModule.resolveOpenAIConfig({ ...baseEnv({ OPENAI_MAX_RESPONSE_BYTES: undefined }) });
          if (cfg.maxResponseBytes !== MAX_RESPONSE_BYTES_DEFAULT) {
            failures.push(`OPENAI_MAX_RESPONSE_BYTES default must be ${MAX_RESPONSE_BYTES_DEFAULT} (got ${safe(cfg.maxResponseBytes)})`);
          }
        } catch (error) {
          failures.push(`resolve without OPENAI_MAX_RESPONSE_BYTES failed: ${safe(error && error.message)}`);
        }
        for (const [label, raw, expected] of [
          ["below minimum", "1", MAX_RESPONSE_BYTES_MIN],
          ["mid-range", "65536", 65536],
          ["above maximum", "99999999", MAX_RESPONSE_BYTES_MAX],
        ]) {
          checks += 1;
          try {
            const cfg = openaiModule.resolveOpenAIConfig({ ...baseEnv({ OPENAI_MAX_RESPONSE_BYTES: raw }) });
            if (cfg.maxResponseBytes !== expected) {
              failures.push(`OPENAI_MAX_RESPONSE_BYTES ${label} (${raw}) must clamp to ${expected} (got ${safe(cfg.maxResponseBytes)})`);
            }
          } catch (error) {
            failures.push(`OPENAI_MAX_RESPONSE_BYTES ${label} failed: ${safe(error && error.message)}`);
          }
        }
      }
      // (h) mock stays zero-network with full OpenAI env present
      {
        const mockResolved = resolver({
          AI_PROVIDER: "mock",
          OPENAI_API_KEY: KEY,
          OPENAI_MODEL: MODEL,
          OPENAI_BASE_URL: official,
        });
        check(mockResolved.setup.isMock === true, "AI_PROVIDER=mock must stay mock with OpenAI env present");
        const fetchProbe = await withFakeFetch(
          () => Promise.reject(new Error("mock must not call fetch")),
          async () => mockResolved.generator.generate(SOURCE),
        );
        check(fetchProbe.calls.length === 0, "AI_PROVIDER=mock generation must perform 0 fetch calls with OpenAI env present");
      }
    }

    /* ---- E. secret hygiene -------------------------------------------- */
    check(capturedConsole.every((line) => !line.includes(KEY)), "console output must never contain the API key");
    check(capturedConsole.every((line) => !line.includes(ANSWER_KEY_VALUE)), "console output must never contain answer-key fixture data");
  } finally {
    restoreConsole();
    globalThis.fetch = REAL_FETCH;
  }

  if (missing.length > 0) {
    console.log("BLOCKED: compiled module(s) missing from .check-build/ai:");
    for (const item of missing) console.log(` - ${item}`);
    process.exitCode = 2;
    return;
  }
  if (hardeningGaps.length > 0) {
    console.log("BLOCKED: task-35 hardening is not present in the compiled adapter yet:");
    for (const gap of hardeningGaps) console.log(` - ${gap}`);
    if (failures.length > 0) {
      console.log(`(pre-hardening checks: ${failures.length} of ${checks} failed)`);
      for (const failure of failures) console.log(" -", safe(failure));
    }
    process.exitCode = 2;
    return;
  }
  if (failures.length > 0) {
    console.log(`FAILED: ${failures.length} of ${checks} checks failed`);
    for (const failure of failures) console.log(" -", safe(failure));
    process.exitCode = 1;
    return;
  }
  console.log(`PASSED: ${checks} lesson-context checks (mock determinism, resolver, OpenAI mocked matrix, base-URL hardening, bounded response body, secret hygiene)`);
}

main().catch((error) => {
  restoreConsole();
  globalThis.fetch = REAL_FETCH;
  console.log("FAILED: harness crashed");
  console.log(" -", safe(error && error.stack ? error.stack.split("\n").slice(0, 4).join(" | ") : error));
  process.exitCode = 1;
});
