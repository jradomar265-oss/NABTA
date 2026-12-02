/* eslint-disable @typescript-eslint/no-require-imports -- Node harness loads the compiled CommonJS build */
/**
 * B1 provenance harness: checks the server-only HMAC signer protocol and the
 * signed-RPC action shape, offline (no network, no DB, no real secret).
 *
 *   tsc -p scripts/ai/tsconfig.check.json
 *   node scripts/ai/check_lesson_context_provenance.cjs
 *
 * Frozen protocol (task-42 / task-41):
 *   fields (exact order, all strings):
 *     ["lcs1", request_id, issued_at_epoch, expires_at_epoch, teacher_id,
 *      lesson_id, agent_run_id, provider, model, prompt_version,
 *      schema_version, source_hash, expected_version, previous_context_id||"",
 *      status, error_message||"", context_text||""]
 *   canonical = "lcs1|" + fields.map(f => sha256hex(utf8(f))).join("|")  // 17 hashes
 *   signature = hmacSha256Hex(secret, canonical)
 *   secret: env LESSON_CONTEXT_PROVENANCE_SECRET (>= 32 bytes) / Vault
 *   secret name `lesson_context_provenance_hmac_v1`.
 *
 * The expected canonical string and signature below were computed independently
 * with Node's crypto for a fixed fields object and a TEST-ONLY secret. The test
 * secret is synthetic and never a real deployment secret.
 */
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

const BUILD = path.join(__dirname, "..", "..", ".check-build");
const SIGNER_COMPILED = path.join(BUILD, "server", "provenance", "sign-lesson-context.js");
const SIGNER_SOURCE = path.join(__dirname, "..", "..", "src", "lib", "server", "provenance", "sign-lesson-context.ts");
const ACTION_SOURCE = path.join(__dirname, "..", "..", "src", "lib", "server", "ai-actions", "lesson-context-core.ts");

const SECRET_ENV = "LESSON_CONTEXT_PROVENANCE_SECRET";
const VAULT_SECRET_NAME = "lesson_context_provenance_hmac_v1";
const TEST_SECRET = "qa-TEST-SECRET-MARKER-NEVER-PRINT-0123456789abcdef0123456789abcdef";
const SECRET_MARKER = "TEST-SECRET-MARKER-NEVER-PRINT";

let checks = 0;
const failures = [];
function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}
const safe = (value) => String(value === undefined || value === null ? value : value)
  .split(TEST_SECRET).join("[redacted]")
  .split(SECRET_MARKER).join("[redacted]")
  .slice(0, 500);

const FIELD_ORDER = [
  "lcs1",
  "requestId",
  "issuedAtEpoch",
  "expiresAtEpoch",
  "teacherId",
  "lessonId",
  "agentRunId",
  "provider",
  "model",
  "promptVersion",
  "schemaVersion",
  "sourceHash",
  "expectedVersion",
  "previousContextId",
  "status",
  "errorMessage",
  "contextText",
];
const USER_FIELDS = FIELD_ORDER.slice(1);

const FIELDS = {
  requestId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  issuedAtEpoch: "1763337600",
  expiresAtEpoch: "1763337900",
  teacherId: "7e000000-0000-4000-8000-000000000001",
  lessonId: "7e000000-0000-4000-8000-000000000021",
  agentRunId: "9e000000-0000-4000-8000-000000000042",
  provider: "openai",
  model: "gpt-test-2026",
  promptVersion: "lesson-context.openai.v1",
  schemaVersion: "1",
  sourceHash: "lcs1_0123abcd",
  expectedVersion: "8",
  previousContextId: "7e000000-0000-4000-8000-0000000000c4",
  status: "succeeded",
  errorMessage: "",
  contextText: JSON.stringify({
    overview: "Food chains show how energy moves from producers to consumers.",
    uncertainties: [],
  }),
};

const EXPECTED_CANONICAL =
  "lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|799bacfd1e4ab9f6b46ee407eb52e29163df63ff67aae3492fb63d328d994ab5";
const EXPECTED_SIGNATURE = "1098f704100c882b057ee0b26dcd4b72a239bd3688adf7e1ca3a0640387e7f53";
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/;

const sha256hex = (value) => crypto.createHash("sha256").update(String(value), "utf8").digest("hex");

function withFields(overrides) {
  return { ...FIELDS, ...(overrides || {}) };
}

function loadSigner() {
  try {
    return require(SIGNER_COMPILED);
  } catch (error) {
    return { __loadError: error };
  }
}

function main() {
  const signer = loadSigner();
  if (signer.__loadError) {
    console.log("BLOCKED: compiled signer module is missing:", safe(signer.__loadError.message));
    console.log("Expected: .check-build/server/provenance/sign-lesson-context.js");
    console.log("Run `tsc -p scripts/ai/tsconfig.check.json` after task-42 lands.");
    process.exitCode = 2;
    return;
  }

  // --- exports ---------------------------------------------------------
  check(typeof signer.canonicalLessonContextPayload === "function", "signer must export canonicalLessonContextPayload");
  check(typeof signer.signLessonContextPayload === "function", "signer must export signLessonContextPayload");
  check(typeof signer.provenanceSigningConfigured === "function", "signer must export provenanceSigningConfigured");
  check(signer.LESSON_CONTEXT_PROVENANCE_SECRET_ENV === SECRET_ENV, "signer must export the frozen secret env constant");
  check(signer.LESSON_CONTEXT_PROVENANCE_RPC === "record_lesson_context_signed", "signer must export the frozen RPC name constant");
  check(signer.LESSON_CONTEXT_PROVENANCE_DOMAIN === "lcs1", "signer must export the frozen lcs1 domain constant");
  check(signer.LESSON_CONTEXT_PROVENANCE_MAX_CLOCK_SKEW_SECONDS === 300, "signer must export the 300s clock-skew constant");
  if (typeof signer.canonicalLessonContextPayload !== "function" || typeof signer.signLessonContextPayload !== "function") {
    console.log(`FAILED: ${failures.length} of ${checks} checks failed (required exports missing)`);
    for (const failure of failures) console.log(" -", safe(failure));
    process.exitCode = 1;
    return;
  }

  // --- known vector + canonical determinism ----------------------------
  const canonicalA = signer.canonicalLessonContextPayload(FIELDS);
  const canonicalB = signer.canonicalLessonContextPayload(withFields());
  const canonicalC = signer.canonicalLessonContextPayload({ ...FIELDS });
  const signatureA = signer.signLessonContextPayload(FIELDS, TEST_SECRET);
  const signatureB = signer.signLessonContextPayload(withFields(), TEST_SECRET);

  check(canonicalA === EXPECTED_CANONICAL, "known-vector canonical payload must match the independently computed value");
  check(canonicalA === canonicalB && canonicalB === canonicalC, "canonical payload must be deterministic across calls/objects");
  check(signatureA === EXPECTED_SIGNATURE, "known-vector HMAC-SHA256 signature must match the independently computed value");
  check(signatureA === signatureB, "signature must be deterministic for identical fields");
  check(SIGNATURE_PATTERN.test(signatureA), "signature must be 64 lowercase hex characters");
  check(canonicalA.length === 1109, `canonical payload must be 1109 chars (saw ${canonicalA.length})`);
  check(canonicalA.startsWith("lcs1|"), "canonical payload must start with the lcs1 version tag");

  const segments = canonicalA.split("|");
  check(segments.length === 18, `canonical payload must contain lcs1 + 17 hash segments (saw ${segments.length})`);
  check(segments[0] === "lcs1", "first canonical segment must be the literal lcs1 tag");
  const hashSegments = segments.slice(1);
  check(hashSegments.every((segment) => /^[0-9a-f]{64}$/.test(segment)), "all 17 canonical segments after lcs1 must be lowercase SHA-256 hex");
  FIELD_ORDER.forEach((field, index) => {
    const expected = sha256hex(field === "lcs1" ? "lcs1" : FIELDS[field] ?? "");
    const actual = hashSegments[index];
    check(actual === expected, `canonical hash #${index} must be SHA-256 of field ${field}`);
  });

  // --- tamper detection per security-sensitive field -------------------
  for (const field of USER_FIELDS) {
    const original = FIELDS[field];
    const mutated = original === "" ? "tampered" : `${original}-tampered`;
    const tamperedFields = withFields({ [field]: mutated });
    const tamperedCanonical = signer.canonicalLessonContextPayload(tamperedFields);
    const tamperedSignature = signer.signLessonContextPayload(tamperedFields, TEST_SECRET);
    check(tamperedCanonical !== EXPECTED_CANONICAL, `tampering ${field} must change the canonical payload`);
    check(tamperedSignature !== EXPECTED_SIGNATURE, `tampering ${field} must change the signature`);
  }
  {
    const swapped = withFields({ provider: FIELDS.model, model: FIELDS.provider });
    check(
      signer.canonicalLessonContextPayload(swapped) !== EXPECTED_CANONICAL,
      "swapping provider/model values must change the canonical payload (order matters)",
    );
  }

  // --- fail-closed secret handling ------------------------------------
  const badSecrets = [
    ["missing", ""],
    ["too short", "short-secret"],
    ["31 bytes", "x".repeat(31)],
  ];
  for (const [label, secret] of badSecrets) {
    let threw = false;
    let text = "";
    try {
      signer.signLessonContextPayload(FIELDS, secret);
    } catch (error) {
      threw = true;
      text = `${error && error.message} ${error && error.stack}`;
    }
    check(threw === true, `signing with a ${label} secret must fail closed`);
    check(!text.includes(SECRET_MARKER) && !text.includes(TEST_SECRET), `a ${label}-secret error must not echo a secret`);
  }
  {
    let threw = false;
    try {
      signer.signLessonContextPayload(FIELDS, "x".repeat(32));
    } catch {
      threw = true;
    }
    check(threw === false, "a 32-byte secret must be accepted (minimum length)");
  }
  {
    const envCases = [
      ["missing", {}, false],
      ["empty", { [SECRET_ENV]: "" }, false],
      ["short", { [SECRET_ENV]: "short-secret" }, false],
      ["31 bytes", { [SECRET_ENV]: "x".repeat(31) }, false],
      ["valid test secret", { [SECRET_ENV]: TEST_SECRET }, true],
      ["32 bytes", { [SECRET_ENV]: "x".repeat(32) }, true],
    ];
    for (const [label, env, expected] of envCases) {
      const configured = signer.provenanceSigningConfigured(env);
      check(Boolean(configured) === expected, `provenanceSigningConfigured must be ${expected} for a ${label} secret`);
      if (String(configured).includes(SECRET_MARKER)) failures.push("provenanceSigningConfigured must not echo the secret");
    }
  }
  {
    let text = "";
    try {
      signer.signLessonContextPayload(withFields(), "");
    } catch (error) {
      text = `${error && error.message} ${error && error.stack}`;
    }
    check(!text.includes(TEST_SECRET) && !text.includes(SECRET_MARKER), "signing errors must never include the secret value");
  }

  // --- Unicode, nullability, whitespace and boundary vectors -------------
  const canonicalFieldValues = (fields) => [
    "lcs1",
    fields.requestId,
    fields.issuedAtEpoch,
    fields.expiresAtEpoch,
    fields.teacherId,
    fields.lessonId,
    fields.agentRunId,
    fields.provider,
    fields.model,
    fields.promptVersion,
    fields.schemaVersion,
    fields.sourceHash,
    fields.expectedVersion,
    fields.previousContextId,
    fields.status,
    fields.errorMessage,
    fields.contextText,
  ].map((value) => (value === null || value === undefined ? "" : String(value)));

  const expectedCanonical = (fields) =>
    `lcs1|${canonicalFieldValues(fields).map(sha256hex).join("|")}`;
  const expectedSignature = (fields, secret) =>
    crypto.createHmac("sha256", Buffer.from(secret, "utf8"))
      .update(expectedCanonical(fields), "utf8")
      .digest("hex");

  const assertSignerParity = (label, fields, secret = TEST_SECRET) => {
    const canonical = signer.canonicalLessonContextPayload(fields);
    const signature = signer.signLessonContextPayload(fields, secret);
    check(canonical === expectedCanonical(fields), `${label}: canonical payload must match independent SHA-256 field hashing`);
    check(signature === expectedSignature(fields, secret), `${label}: signature must match independent HMAC-SHA256`);
    check(SIGNATURE_PATTERN.test(signature), `${label}: signature must be 64 lowercase hex characters`);
    return signature;
  };

  const unicodeCases = [
    ["Arabic", "مرحبا بالعالم"],
    ["emoji ZWJ", "👩🏽‍🏫"],
    ["mixed Unicode", "naïve café — 你好 — مرحبا"],
    ["empty context", ""],
    ["leading/trailing whitespace", "  padded  "],
    ["newlines/tabs", "line one\n\tline two\r\nline three"],
  ];
  for (const [label, text] of unicodeCases) {
    assertSignerParity(label, withFields({ contextText: JSON.stringify({ text }) }));
  }

  {
    const nfc = withFields({ contextText: JSON.stringify({ text: "é" }) });
    const nfd = withFields({ contextText: JSON.stringify({ text: "e\u0301" }) });
    check(
      signer.canonicalLessonContextPayload(nfc) !== signer.canonicalLessonContextPayload(nfd),
      "NFC and NFD values must produce different canonical payloads",
    );
    check(
      signer.signLessonContextPayload(nfc, TEST_SECRET) !== signer.signLessonContextPayload(nfd, TEST_SECRET),
      "NFC and NFD values must produce different signatures",
    );
  }

  {
    const nullable = withFields({ previousContextId: null, errorMessage: null, contextText: "" });
    assertSignerParity("null/empty nullable fields", nullable);
    check(
      signer.canonicalLessonContextPayload(nullable) === signer.canonicalLessonContextPayload(withFields({
        previousContextId: "", errorMessage: "", contextText: "",
      })),
      "null and empty nullable fields must canonicalise identically",
    );
  }

  // Secret byte-length boundaries, including multi-byte UTF-8.
  const secretCases = [
    ["31 ASCII bytes", "x".repeat(31), false],
    ["32 ASCII bytes", "x".repeat(32), true],
    ["33 ASCII bytes", "x".repeat(33), true],
    ["30 bytes / 15 é", "é".repeat(15), false],
    ["32 bytes / 16 é", "é".repeat(16), true],
    ["28 bytes / 7 emoji", "😀".repeat(7), false],
    ["32 bytes / 8 emoji", "😀".repeat(8), true],
  ];
  for (const [label, secret, shouldAccept] of secretCases) {
    let accepted = true;
    let thrown = "";
    try {
      signer.signLessonContextPayload(FIELDS, secret);
    } catch (error) {
      accepted = false;
      thrown = String(error && error.message);
    }
    check(accepted === shouldAccept, `secret boundary ${label} must ${shouldAccept ? "be accepted" : "fail closed"}`);
    if (!shouldAccept) check(!thrown.includes(secret), `secret boundary ${label} error must not echo the secret`);
  }

  {
    const exact = signer.signLessonContextPayload(FIELDS, TEST_SECRET);
    const newline = signer.signLessonContextPayload(FIELDS, `${TEST_SECRET}\n`);
    const trailingSpace = signer.signLessonContextPayload(FIELDS, `${TEST_SECRET} `);
    check(exact !== newline, "a trailing newline in the secret must change the signature");
    check(exact !== trailingSpace, "trailing whitespace in the secret must change the signature");
    check(signer.signLessonContextPayload(FIELDS, TEST_SECRET) === exact, "the exact secret must remain deterministic");
  }

  // Existing per-field tamper test covers all 17 fields; additionally prove
  // Unicode/whitespace field changes alter both canonical and signature.
  {
    const original = withFields({ contextText: JSON.stringify({ text: "مرحبا" }) });
    const tampered = withFields({ contextText: JSON.stringify({ text: "مرحبا!" }) });
    check(
      signer.canonicalLessonContextPayload(original) !== signer.canonicalLessonContextPayload(tampered),
      "Unicode context tampering must change the canonical payload",
    );
    check(
      signer.signLessonContextPayload(original, TEST_SECRET) !== signer.signLessonContextPayload(tampered, TEST_SECRET),
      "Unicode context tampering must change the signature",
    );
  }

  {
    const signature = signer.signLessonContextPayload(FIELDS, TEST_SECRET);
    check(signature.length === 64, "signature must be 64 characters");
    check(signature.slice(0, -1) !== signature, "truncated signature must differ from the valid signature");
    const mutated = `${signature.slice(0, -1)}${signature.endsWith("0") ? "1" : "0"}`;
    check(mutated !== signature, "single-character signature mutation must differ from the valid signature");
  }

  // Context-size boundaries mirroring migration 020's length() contract.
  {
    const signerMax = signer.LESSON_CONTEXT_PROVENANCE_MAX_CONTEXT_CHARS;
    check(signerMax === 200000, "signer context limit must match migration 020 (200000)");
    const atLimit = "x".repeat(200000);
    assertSignerParity("context at 200000 chars", withFields({ contextText: atLimit }));
    const unicodeAtLimit = "あ".repeat(200000);
    assertSignerParity("Unicode context at 200000 chars", withFields({ contextText: unicodeAtLimit }));

    for (const [label, oversized] of [
      ["ASCII context at 200001 chars", "x".repeat(200001)],
      ["Unicode context at 200001 chars", "あ".repeat(200001)],
    ]) {
      let threw = false;
      try {
        signer.signLessonContextPayload(withFields({ contextText: oversized }), TEST_SECRET);
      } catch {
        threw = true;
      }
      check(threw, `${label} must fail closed at the signer boundary`);
    }
  }

  // Static contract checks for the pending SQL migration. These do not execute SQL.
  {
    const migrationPath = path.join(__dirname, "..", "..", "supabase", "migrations", "202611010020_lesson_context_provenance.sql");
    const migration = fs.readFileSync(migrationPath, "utf8");
    check(migration.includes("octet_length(v_secret) < 32"), "migration 020 must enforce the 32-byte Vault secret minimum using octet_length");
    check(!/if\s+v_secret\s+is\s+null\s+then/i.test(migration), "migration 020 must not retain the NULL-only secret check");
    check(migration.includes("length(coalesce(p_context_text, '')) > 200000"), "migration 020 context limit must remain 200000 characters");
  }

  // --- shared 17-field fixture (same vectors mirrored by SQL test) -------
  {
    const fixturePath = path.join(__dirname, "fixtures", "lesson-context-provenance-vectors.json");
    const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const fixtureSecret = Buffer.from(fixture.secretHex, "hex").toString("utf8");
    check(Buffer.byteLength(fixtureSecret, "utf8") === 32, "shared fixture secret must be exactly 32 UTF-8 bytes");
    check(Array.isArray(fixture.cases) && fixture.cases.length === 8, "shared fixture must contain 8 vectors");
    for (const vector of fixture.cases) {
      const canonical = signer.canonicalLessonContextPayload(vector.fields);
      const signature = signer.signLessonContextPayload(vector.fields, fixtureSecret);
      check(canonical === vector.expectedCanonical, `shared vector ${vector.label}: canonical must match independently generated value`);
      check(signature === vector.expectedSignature, `shared vector ${vector.label}: HMAC must match independently generated value`);
      check(SIGNATURE_PATTERN.test(vector.expectedSignature), `shared vector ${vector.label}: expected signature must be lowercase 64-char hex`);
      check(canonical.length === 1109, `shared vector ${vector.label}: canonical must be 1109 chars`);
      check(canonical.split("|").length === 18, `shared vector ${vector.label}: canonical must contain lcs1 + 17 hashes`);
    }
  }

  // --- frozen field/type contract surface ------------------------------
  const signerSource = fs.existsSync(SIGNER_SOURCE) ? fs.readFileSync(SIGNER_SOURCE, "utf8") : "";
  check(signerSource.length > 0, "signer source file must exist");
  check(signerSource.includes("typeof window"), "signer must refuse to load in a browser (typeof window guard)");
  check(signerSource.includes("node:crypto"), "signer must use node:crypto");
  check(signerSource.includes("createHmac"), "signer must use createHmac");
  check(signerSource.includes("createHash"), "signer must use createHash");
  check(!/^\s*["']use server["']\s*;?\s*$/m.test(signerSource), "signer must not be a 'use server' module");
  check(!/from\s+["']server-only["']/.test(signerSource), "signer must not import the unavailable server-only package");
  check(signerSource.includes("lcs1") || signerSource.includes(JSON.stringify("lcs1")), "signer must contain the lcs1 canonical version tag");
  check(signerSource.includes("LESSON_CONTEXT_PROVENANCE_SECRET_ENV") || signerSource.includes(SECRET_ENV), "signer must reference the frozen secret env name");
  check(signerSource.includes(VAULT_SECRET_NAME), "signer must document the matching Vault secret name");
  check(!/sk-[A-Za-z0-9_-]{20,}/.test(signerSource), "signer must not contain a hardcoded API/secret-looking value");
  check(!/console\.(log|error|warn)\([^)]*secret/i.test(signerSource), "signer must not log the secret");
  check(!signerSource.includes("SERVICE_ROLE"), "signer must not reference a service-role key");

  // --- action uses the signed RPC and the frozen parameter names ------
  const action = fs.existsSync(ACTION_SOURCE) ? fs.readFileSync(ACTION_SOURCE, "utf8") : "";
const approvalAction = fs.readFileSync(path.join(__dirname, "..", "..", "src", "app", "actions", "lesson-context.ts"), "utf8");
  check(action.length > 0, "lesson-context action source must exist");
  check(action.includes("record_lesson_context_signed"), "action must call the record_lesson_context_signed RPC");
  check(/\.rpc\(\s*(?:["']record_lesson_context_signed["']|LESSON_CONTEXT_PROVENANCE_RPC)/.test(action), "action must invoke the RPC via supabase.rpc(...)");
  const rpcParams = [
    "p_request_id",
    "p_issued_at_epoch",
    "p_expires_at_epoch",
    "p_teacher_id",
    "p_lesson_id",
    "p_agent_run_id",
    "p_provider",
    "p_model",
    "p_prompt_version",
    "p_schema_version",
    "p_source_hash",
    "p_expected_version",
    "p_previous_context_id",
    "p_status",
    "p_error_message",
    "p_context_text",
    "p_signature",
  ];
  for (const param of rpcParams) {
    check(new RegExp(`\\b${param}\\b`).test(action), `action must pass the frozen RPC parameter ${param}`);
  }
  check(action.includes("provenanceSigningConfigured"), "action must check provenanceSigningConfigured before generation");
  check(action.includes("signLessonContextPayload"), "action must sign with signLessonContextPayload");
  check(
    /LESSON_CONTEXT_PROVENANCE_SECRET_ENV|LESSON_CONTEXT_PROVENANCE_SECRET\b|readLessonContextProvenanceSecret/.test(action),
    "action must reference the LESSON_CONTEXT_PROVENANCE_SECRET env name (directly or via the signer constant)",
  );
  check(!/from\(\s*["']agent_runs["']\s*\)[\s\S]{0,120}\.insert\(/.test(action), "action must not insert agent_runs directly (RPC owns audit writes)");
  check(!/from\(\s*["']lesson_contexts["']\s*\)[\s\S]{0,120}\.insert\(/.test(action), "action must not insert lesson_contexts directly (RPC owns drafts)");
  check(!/SERVICE_ROLE|service_role/i.test(action), "action must not use a service-role key");
  check(/provenanceSigningConfigured/.test(action) && action.indexOf("provenanceSigningConfigured") < action.indexOf("generator.generate", action.indexOf("provenanceSigningConfigured")), "action must fail closed on signing config BEFORE the provider generation call");
  check(approvalAction.includes("approveLessonContext") && /from\(\s*["']lesson_contexts["']\s*\)[\s\S]{0,120}\.update\(/.test(approvalAction), "approval UPDATE must remain in the action");

  if (failures.length > 0) {
    console.log(`FAILED: ${failures.length} of ${checks} provenance checks failed`);
    for (const failure of failures) console.log(" -", safe(failure));
    process.exitCode = 1;
    return;
  }
  console.log(`PASSED: ${checks} provenance checks (known vector, canonical 17-field order, tamper matrix, fail-closed secret, action RPC contract)`);
}

main();
