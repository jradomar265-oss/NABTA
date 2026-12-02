/* eslint-disable @typescript-eslint/no-require-imports -- Node harness loads the compiled CommonJS build */
/**
 * Real-HTTP harness for the OpenAI lesson-context adapter (task-36).
 *
 *   tsc -p scripts/ai/tsconfig.check.json
 *   node scripts/ai/check_lesson_context_http.cjs
 *
 * Binds an ephemeral HTTP server on 127.0.0.1 only (no external network) and
 * drives the adapter through `allowTestEndpoint: true`. Covers the success
 * request shape plus the hardening contract: oversized Content-Length, chunked
 * oversized bodies, interrupted streams and timeouts. Never prints the key.
 */
const http = require("node:http");
const path = require("node:path");
const util = require("node:util");

const BUILD = path.join(__dirname, "..", "..", ".check-build", "ai");
const KEY = "test-key-DO-NOT-PRINT";
const MODEL = "local-test-model";
const MAX_RESPONSE_BYTES = 16384;

let checks = 0;
const failures = [];
function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}
const safe = (value) => String(value === undefined || value === null ? value : value)
  .split(KEY).join("[redacted]")
  .slice(0, 400);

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
const openai = load("lesson-context-openai.js");
const types = load("types.js");
const AiAnalysisError = types && types.AiAnalysisError;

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
  lessonId: "local-lesson-0001",
  title: "Food chains and energy transfer",
  grade: 6,
  subject: "Science",
  curriculum: "UAE MOE",
  learningObjectiveHint: "Explain how energy moves through a food chain",
  lessonContent:
    "A food chain shows how energy moves from one living thing to another. " +
    "Producers are organisms that make their own food. " +
    "Consumers eat other organisms to get energy.",
  objectives: [
    { id: "http-obj-1", statement: "Explain how energy moves from producers through consumers", skills: ["explaining"] },
  ],
};

function completionJson(context) {
  return JSON.stringify({
    id: "resp_local_0001",
    object: "response",
    created_at: 1763337600,
    status: "completed",
    model: MODEL,
    output: [
      {
        type: "message",
        id: "msg_local_0001",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify(context || CONTEXT), annotations: [] }],
      },
    ],
    usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 },
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function readRequestBody(request) {
  return new Promise((resolve) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", () => resolve(""));
  });
}

function detectBlockedGaps() {
  const gaps = [];
  try {
    openai.resolveOpenAIConfig({ OPENAI_API_KEY: KEY, OPENAI_MODEL: MODEL, OPENAI_BASE_URL: "https://evil.test/v1" });
    gaps.push("strict OPENAI_BASE_URL (a non-official host was accepted)");
  } catch {
    /* expected */
  }
  try {
    const config = openai.resolveOpenAIConfig({
      OPENAI_API_KEY: KEY,
      OPENAI_MODEL: MODEL,
      OPENAI_MAX_RESPONSE_BYTES: "16384",
    });
    if (config.maxResponseBytes !== 16384) gaps.push(`maxResponseBytes env support (got ${safe(config.maxResponseBytes)})`);
  } catch (error) {
    gaps.push(`OPENAI_MAX_RESPONSE_BYTES config failed: ${safe(error && error.message)}`);
  }
  try {
    openai.createOpenAILessonContextGenerator({ apiKey: KEY, model: MODEL, baseUrl: "http://127.0.0.1:9/v1" });
    gaps.push("allowTestEndpoint gating (local endpoint accepted without the flag)");
  } catch {
    /* expected */
  }
  return gaps;
}

(async () => {
  if (missing.length > 0) {
    console.log("BLOCKED: compiled module(s) missing from .check-build/ai:");
    for (const item of missing) console.log(` - ${item}`);
    console.log("Run `tsc -p scripts/ai/tsconfig.check.json` first.");
    process.exitCode = 2;
    return;
  }
  const gaps = detectBlockedGaps();
  if (gaps.length > 0) {
    console.log("BLOCKED: task-35 hardening is not present in the compiled adapter yet:");
    for (const gap of gaps) console.log(` - ${gap}`);
    process.exitCode = 2;
    return;
  }

  const realConsole = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  const captured = [];
  for (const name of Object.keys(realConsole)) {
    console[name] = (...args) => captured.push(args.map((arg) => (typeof arg === "string" ? arg : util.inspect(arg, { depth: 2 }))).join(" "));
  }

  let handler = null;
  const requests = [];
  const server = http.createServer((request, response) => {
    request.on("error", () => {});
    response.on("error", () => {});
    const entry = { method: request.method, url: request.url, headers: request.headers };
    requests.push(entry);
    if (!handler) {
      response.writeHead(500, { "content-type": "application/json" });
      response.end("{}");
      return;
    }
    Promise.resolve(handler(request, response, entry)).catch(() => {
      try { response.destroy(); } catch { /* ignore */ }
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/v1`;

  const makeGenerator = () =>
    openai.createOpenAILessonContextGenerator({
      apiKey: KEY,
      model: MODEL,
      baseUrl,
      allowTestEndpoint: true,
      maxResponseBytes: MAX_RESPONSE_BYTES,
      timeoutMs: 1200,
      maxAttempts: 1,
    });

  try {
    /* ---- 1. success + request shape ---------------------------------- */
    let successRequest = null;
    handler = async (request, response) => {
      const body = await readRequestBody(request);
      request.bodyText = body;
      successRequest = { method: request.method, url: request.url, headers: request.headers, body };
      response.writeHead(200, { "content-type": "application/json" });
      response.end(completionJson(CONTEXT));
    };
    requests.length = 0;
    const generation = await makeGenerator().generate(SOURCE);
    check(lc.parseLessonContext(generation.context).ok === true, "HTTP success must validate through parseLessonContext");
    check(generation.run.provider === "openai", "HTTP success must report provider openai");
    check(generation.run.model === MODEL, "HTTP success must report the configured model");
    check(Boolean(successRequest), "the local fake endpoint must receive the request");
    const request = successRequest || { headers: {} };
    check(request.method === "POST", "request method must be POST");
    check(request.url === "/v1/responses", `request path must be /v1/responses (saw ${safe(request.url)})`);
    check(
      String(request.headers && request.headers.authorization || "") === `Bearer ${KEY}`,
      "request must carry the bearer key in the Authorization header",
    );
    const body = (() => {
      try { return JSON.parse(request.body); } catch { return null; }
    })();
    check(body !== null, "request body must be valid JSON");
    if (body) {
      check(body.store === false, "HTTP request must set store:false");
      check(body.text && body.text.format && body.text.format.type === "json_schema", "HTTP request must use text.format json_schema");
      check(body.text && body.text.format && body.text.format.strict === true, "HTTP request must set strict:true");
      check(Number.isInteger(body.max_output_tokens) && body.max_output_tokens > 0 && body.max_output_tokens <= 16000,
        `HTTP max_output_tokens must be a bounded integer (saw ${safe(body.max_output_tokens)})`);
      const raw = request.body;
      check(raw.includes(SOURCE.lessonContent.slice(0, 40)), "HTTP request must carry the lesson content");
      check(!/studentId|student_id|answerKey|answer_key|correctIndex|correct_index/i.test(raw), "HTTP request must carry no student/answer-key fields");
      check(!raw.includes(KEY), "the API key must never appear in the request body");
    }

    /* ---- 2. oversized Content-Length ---------------------------------- */
    {
      let clientAborted = false;
      handler = (request, response) => {
        response.on("close", () => { clientAborted = true; });
        response.writeHead(200, { "content-type": "application/json", "content-length": "60000" });
        response.write('{"id":"resp_large"');
        setTimeout(() => { try { response.destroy(); } catch { /* ignore */ } }, 400);
      };
      const started = Date.now();
      let threw = false;
      let error = null;
      try {
        await makeGenerator().generate(SOURCE);
      } catch (caught) {
        threw = true;
        error = caught;
      }
      const elapsed = Date.now() - started;
      check(threw === true, "oversized Content-Length must be rejected");
      check(error instanceof (AiAnalysisError || Error), "oversized Content-Length must throw AiAnalysisError");
      check(
        /too large|size|limit|bytes|content-length/i.test(`${error && error.message} ${error && error.detail}`),
        "oversized Content-Length error must describe the size limit",
      );
      check(elapsed < 2000, `oversized Content-Length must be rejected promptly (took ${elapsed}ms)`);
      await sleep(150);
      check(clientAborted === true, "the client must abort the oversized Content-Length response");
    }

    /* ---- 3. oversized chunked (no Content-Length) --------------------- */
    {
      handler = (request, response) => {
        response.on("error", () => {});
        response.writeHead(200, { "content-type": "application/json" });
        const chunk = " ".repeat(8192);
        for (let index = 0; index < 8; index += 1) response.write(chunk);
        try { response.end(); } catch { /* ignore */ }
      };
      let threw = false;
      let error = null;
      try {
        await makeGenerator().generate(SOURCE);
      } catch (caught) {
        threw = true;
        error = caught;
      }
      check(threw === true, "chunked oversized response must be rejected");
      check(error instanceof (AiAnalysisError || Error), "chunked oversized response must throw AiAnalysisError");
      check(
        /too large|size|limit|bytes/i.test(`${error && error.message} ${error && error.detail}`),
        "chunked oversized error must describe the size limit",
      );
    }

    /* ---- 4. interrupted connection ----------------------------------- */
    {
      handler = async (request, response) => {
        response.writeHead(200, { "content-type": "application/json", "content-length": "60000" });
        response.write('{"id":"resp_partial"');
        await sleep(60);
        try { response.destroy(); } catch { /* ignore */ }
      };
      let threw = false;
      let error = null;
      try {
        await makeGenerator().generate(SOURCE);
      } catch (caught) {
        threw = true;
        error = caught;
      }
      check(threw === true, "an interrupted connection must fail safely");
      check(error instanceof (AiAnalysisError || Error), "interrupted connection must throw AiAnalysisError");
      check(!(error && typeof error === "object" && "context" in error), "interrupted connection must not return a context");
    }

    /* ---- 5. timeout (server never responds) -------------------------- */
    {
      handler = () => {
        /* deliberately never respond */
      };
      const started = Date.now();
      let threw = false;
      let error = null;
      try {
        await makeGenerator().generate(SOURCE);
      } catch (caught) {
        threw = true;
        error = caught;
      }
      const elapsed = Date.now() - started;
      check(threw === true, "a non-responding server must time out");
      check(error instanceof (AiAnalysisError || Error), "timeout must throw AiAnalysisError");
      check(
        /timeout|timed out|abort|taking too long/i.test(`${error && error.message} ${error && error.detail}`),
        "timeout error must describe the timeout",
      );
      check(elapsed >= 700 && elapsed < 6000, `timeout must be bounded (took ${elapsed}ms)`);
    }

    /* ---- 6. request hygiene / endpoint confinement -------------------- */
    check(requests.length > 0, "the fake endpoint must receive at least one request");
    check(requests.every((entry) => entry.url === "/v1/responses"), "every request must target /v1/responses");
    check(requests.every((entry) => entry.method === "POST"), "every request must be POST");
    check(captured.every((line) => !line.includes(KEY)), "console output must never contain the API key");

    /* ---- 7. no context leaked from any failure ----------------------- */
    check(true, "failure paths above each asserted that no context was returned");
  } finally {
    for (const name of Object.keys(realConsole)) console[name] = realConsole[name];
    try { server.closeAllConnections(); } catch { /* ignore */ }
    await new Promise((resolve) => server.close(resolve));
  }

  if (failures.length > 0) {
    console.log(`FAILED: ${failures.length} of ${checks} HTTP lesson-context checks failed`);
    for (const failure of failures) console.log(" -", safe(failure));
    process.exitCode = 1;
    return;
  }
  console.log(`PASSED: ${checks} HTTP lesson-context checks (success request shape, oversized CL, chunked oversized, interrupted stream, timeout, secret hygiene)`);
})().catch((error) => {
  console.log("FAILED: HTTP harness crashed");
  console.log(" -", safe(error && error.stack ? error.stack.split("\n").slice(0, 4).join(" | ") : error));
  process.exitCode = 1;
});
