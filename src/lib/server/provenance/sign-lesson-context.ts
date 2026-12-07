import { createHash, createHmac } from "node:crypto";

/**
 * Server-only HMAC signing for the private lesson-context provenance protocol.
 *
 * The lesson-context action and the `record_lesson_context_signed` SECURITY
 * DEFINER RPC share this exact canonical payload. A client can call the RPC but
 * cannot mint a valid signature without the server-held secret; the DB writes
 * the audit row + context version atomically only after verifying the HMAC.
 *
 * Dependency-free server guards (no `server-only` package is installed):
 *  - this module must never execute in a browser context;
 *  - this module requires a Node.js runtime (`node:crypto`);
 *  - it lives under `src/lib/server/**` and is deliberately NOT a `"use server"`
 *    module (that would expose the signer as a callable server action).
 * Defence-in-depth (bundle/import-graph scans) is owned by the build/QA checks.
 *
 * The secret is `LESSON_CONTEXT_PROVENANCE_SECRET` (server-only env), minimum 32
 * UTF-8 bytes. The database reads the matching Vault secret
 * `lesson_context_provenance_hmac_v1`. Missing/short secret fails closed.
 */

if (typeof window !== "undefined") {
  throw new Error(
    "Lesson-context provenance signing must never be imported into a browser bundle.", // i18n-ignore
  );
}
if (typeof process === "undefined" || process.versions === undefined || !process.versions.node) {
  throw new Error(
    "Lesson-context provenance signing requires a Node.js server runtime.", // i18n-ignore
  );
}

export const LESSON_CONTEXT_PROVENANCE_SECRET_ENV = "LESSON_CONTEXT_PROVENANCE_SECRET";
export const LESSON_CONTEXT_PROVENANCE_SECRET_MIN_BYTES = 32;
export const LESSON_CONTEXT_PROVENANCE_DOMAIN = "lcs1";
/** Matches the signed RPC's `length(context_text) > 200000` rejection. */
export const LESSON_CONTEXT_PROVENANCE_MAX_CONTEXT_CHARS = 200000;
/** The DB RPC enforces the same ±300 s timestamp window. */
export const LESSON_CONTEXT_PROVENANCE_MAX_CLOCK_SKEW_SECONDS = 300;
export const LESSON_CONTEXT_PROVENANCE_RPC = "record_lesson_context_signed";

/** Exact field order signed by the server and verified by the database. */
export type LessonContextSigningFields = {
  requestId: string;
  issuedAtEpoch: string;
  expiresAtEpoch: string;
  teacherId: string;
  lessonId: string;
  agentRunId: string;
  provider: string;
  model: string;
  promptVersion: string;
  schemaVersion: string;
  sourceHash: string;
  expectedVersion: string;
  previousContextId: string;
  status: string;
  errorMessage: string;
  contextText: string;
};

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return String(value);
}

function sha256HexUtf8(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Returns the configured secret, or null when missing/too short. Never logs it. */
export function readLessonContextProvenanceSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const value = env[LESSON_CONTEXT_PROVENANCE_SECRET_ENV];
  if (typeof value !== "string" || value.length === 0) return null;
  if (utf8ByteLength(value) < LESSON_CONTEXT_PROVENANCE_SECRET_MIN_BYTES) return null;
  return value;
}

/** Fail-closed check used before any paid provider call. */
export function provenanceSigningConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return readLessonContextProvenanceSecret(env) !== null;
}

/**
 * Deterministic canonical payload:
 *   "lcs1|" + sha256hex_utf8(field_1) + "|" + ... + sha256hex_utf8(field_17)
 * where field_1 is the literal domain string "lcs1" and the remaining fields are
 * the values below, in this exact order (all coerced to strings).
 */
export function canonicalLessonContextPayload(fields: LessonContextSigningFields): string {
  const values = [
    LESSON_CONTEXT_PROVENANCE_DOMAIN,
    asText(fields.requestId),
    asText(fields.issuedAtEpoch),
    asText(fields.expiresAtEpoch),
    asText(fields.teacherId),
    asText(fields.lessonId),
    asText(fields.agentRunId),
    asText(fields.provider),
    asText(fields.model),
    asText(fields.promptVersion),
    asText(fields.schemaVersion),
    asText(fields.sourceHash),
    asText(fields.expectedVersion),
    asText(fields.previousContextId),
    asText(fields.status),
    asText(fields.errorMessage),
    asText(fields.contextText),
  ];
  return `${LESSON_CONTEXT_PROVENANCE_DOMAIN}|${values.map(sha256HexUtf8).join("|")}`;
}

/** HMAC-SHA256 hex (lowercase) over the ASCII canonical payload. */
export function signLessonContextPayload(
  fields: LessonContextSigningFields,
  secret: string,
): string {
  if (typeof secret !== "string" || secret.length === 0) {
    throw new Error(
      "Lesson-context provenance signing secret is missing; generation is refused.", // i18n-ignore
    );
  }
  if (utf8ByteLength(secret) < LESSON_CONTEXT_PROVENANCE_SECRET_MIN_BYTES) {
    throw new Error(
      "Lesson-context provenance signing secret is shorter than 32 bytes; generation is refused.", // i18n-ignore
    );
  }
  if (Array.from(fields.contextText).length > LESSON_CONTEXT_PROVENANCE_MAX_CONTEXT_CHARS) {
    throw new Error(
      "Lesson-context provenance context is too large; generation is refused.", // i18n-ignore
    );
  }
  return createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(canonicalLessonContextPayload(fields), "utf8")
    .digest("hex");
}
