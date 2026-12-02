import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(fileURLToPath(new URL("..", import.meta.url)));
export const MIGRATIONS = join(ROOT, "supabase", "migrations");
export const REVIEW = join(ROOT, "deployment-review");

export const ALL_IDS = Array.from({ length: 39 }, (_, index) => String(index + 1).padStart(4, "0"));
export const PENDING_IDS = ALL_IDS.slice(15);
const NAME_RE = /^20261101(\d{4})_[a-z0-9_]+\.sql$/;
const PHASE_PREFIX = "-- NABTA-CANDIDATE-PHASE: ";
const SOURCE_PREFIX = "-- NABTA-CANDIDATE-SOURCE: ";
const BEGIN_PREFIX = "-- NABTA-CANDIDATE-BEGIN: ";
const END_PREFIX = "-- NABTA-CANDIDATE-END: ";
const COLLISION = Buffer.from("NABTA-CANDIDATE-", "ascii");

export function hasReservedMarker(buffer) {
  return buffer.includes(COLLISION);
}

function phaseFor(id) {
  if (id <= 15) return "PHASE 1 - CORE LEARNING FOUNDATION (0001-0015)";
  if (id <= 20) return "PHASE 2 - COMPETITIONS, CONTEXT, PROVENANCE (0016-0020)";
  if (id <= 28) return "PHASE 3 - INTERVENTIONS AND RECOMMENDATIONS (0021-0028)";
  if (id <= 32) return "PHASE 4 - XP SETTLEMENT AND CHAPTERS (0029-0032)";
  return "PHASE 5 - ECONOMY (0033-0039)";
}

export function headerFor(kind) {
  if (kind === "ALL") {
    return Buffer.from(
      "-- NABTA-CANDIDATE-BUNDLE: ALL\n" +
      "-- NABTA-CANDIDATE-VERSION: 2\n" +
      "-- NABTA-CANDIDATE-CANONICAL: 0001-0039\n" +
      "-- WARNING: FRESH/EMPTY DATABASE ONLY. NOT IDEMPOTENT.\n" +
      "-- This is a review artifact. Source files remain the source of truth.\n\n",
      "utf8",
    );
  }
  return Buffer.from(
    "-- NABTA-CANDIDATE-BUNDLE: PENDING\n" +
    "-- NABTA-CANDIDATE-VERSION: 2\n" +
    "-- NABTA-CANDIDATE-CANONICAL: 0016-0039\n" +
    "-- WARNING: ONLY FOR A PROJECT WITH 0001-0015 FULLY VERIFIED.\n" +
    "-- WARNING: NOT IDEMPOTENT. MUST NOT BE RERUN.\n\n",
    "utf8",
  );
}

export function validateSourceNames(names) {
  const failures = [];
  const sqlNames = names.filter((name) => name.endsWith(".sql"));
  const seenFiles = new Set();
  const byVersion = new Map();

  if (sqlNames.length !== ALL_IDS.length) {
    failures.push(`expected ${ALL_IDS.length} SQL sources, found ${sqlNames.length}`);
  }
  for (const name of sqlNames) {
    if (seenFiles.has(name)) failures.push(`duplicate filename: ${name}`);
    seenFiles.add(name);
    const match = NAME_RE.exec(name);
    if (!match) {
      failures.push(`invalid migration filename: ${name}`);
      continue;
    }
    const id = match[1];
    if (byVersion.has(id)) {
      failures.push(`duplicate numeric version ${id}: ${byVersion.get(id)} and ${name}`);
    } else {
      byVersion.set(id, name);
    }
    if (!ALL_IDS.includes(id)) failures.push(`unexpected version ${id}: ${name}`);
  }
  for (const id of ALL_IDS) {
    if (!byVersion.has(id)) failures.push(`missing version ${id}`);
  }
  return { failures, names: sqlNames, byVersion };
}

export function loadSources() {
  const entries = readdirSync(MIGRATIONS);
  const { failures, names, byVersion } = validateSourceNames(entries);
  if (failures.length > 0) throw new Error(failures.join("\n"));

  const sources = new Map();
  for (const name of names) {
    const body = readFileSync(join(MIGRATIONS, name));
    const id = NAME_RE.exec(name)[1];
    if (hasReservedMarker(body)) {
      throw new Error(`source ${name} contains the reserved marker prefix NABTA-CANDIDATE-`);
    }
    sources.set(id, { name, body });
  }
  return { names, byVersion, sources };
}

function framePhase(id) {
  return Buffer.from(`${PHASE_PREFIX}${phaseFor(Number(id))}\n`, "utf8");
}

function frameSource(name) {
  return Buffer.from(`${SOURCE_PREFIX}${name}\n`, "utf8");
}

function frameBegin(name, length) {
  return Buffer.from(`${BEGIN_PREFIX}${name} BYTES: ${length}\n`, "utf8");
}

function frameEnd(name) {
  return Buffer.from(`\n${END_PREFIX}${name}\n`, "utf8");
}

export function buildBundle(kind) {
  const { names, byVersion, sources } = loadSources();
  const expectedIds = kind === "ALL" ? ALL_IDS : PENDING_IDS;
  const selected = expectedIds.map((id) => {
    const entry = byVersion.get(id);
    if (!entry) throw new Error(`missing canonical version ${id}`);
    return entry;
  });
  const parts = [headerFor(kind)];
  let lastPhase = "";
  for (const name of selected) {
    const id = NAME_RE.exec(name)[1];
    const phase = phaseFor(Number(id));
    if (phase !== lastPhase) {
      parts.push(framePhase(id));
      lastPhase = phase;
    }
    const body = sources.get(id).body;
    parts.push(frameSource(name), frameBegin(name, body.length), body, frameEnd(name));
  }
  return { buffer: Buffer.concat(parts), names: selected, sources };
}

export function verifyBundleBuffer(buffer, kind, sources, byVersion) {
  const expectedIds = kind === "ALL" ? ALL_IDS : PENDING_IDS;
  const failures = [];
  let cursor = 0;

  const expect = (expected, label) => {
    const actual = buffer.subarray(cursor, cursor + expected.length);
    if (!actual.equals(expected)) {
      let d = 0;
      const limit = Math.min(actual.length, expected.length);
      while (d < limit && actual[d] === expected[d]) d++;
      failures.push(`${label}: expected ${expected.length} bytes at ${cursor}, mismatch at ${d}`);
      return false;
    }
    cursor += expected.length;
    return true;
  };

  expect(headerFor(kind), "bundle header");
  let lastPhase = "";
  for (const id of expectedIds) {
    const name = byVersion.get(id);
    if (!name) { failures.push(`missing source version ${id}`); break; }
    const source = sources.get(id).body;
    const phase = phaseFor(Number(id));
    if (phase !== lastPhase) {
      expect(framePhase(id), `phase for ${id}`);
      lastPhase = phase;
    }
    expect(frameSource(name), `source header ${id}`);
    const begin = frameBegin(name, source.length);
    expect(begin, `begin marker ${id}`);

    const actualBody = buffer.subarray(cursor, cursor + source.length);
    if (!actualBody.equals(source)) {
      let d = 0;
      const limit = Math.min(actualBody.length, source.length);
      while (d < limit && actualBody[d] === source[d]) d++;
      failures.push(`${name}: body mismatch at byte ${d} (source ${source.length}, candidate ${actualBody.length})`);
    }
    cursor += source.length;
    expect(frameEnd(name), `end marker ${id}`);
  }
  if (cursor !== buffer.length) {
    failures.push(`unaccounted trailing bytes: cursor ${cursor}, length ${buffer.length}`);
  }
  return { failures, cursor, expectedIds, sectionCount: expectedIds.length };
}

export function verifyFile(path, kind, sources, byVersion) {
  return verifyBundleBuffer(readFileSync(path), kind, sources, byVersion);
}
