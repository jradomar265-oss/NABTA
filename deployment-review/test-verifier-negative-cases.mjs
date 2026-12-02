import { Buffer } from "node:buffer";

import {
  ALL_IDS,
  PENDING_IDS,
  buildBundle,
  hasReservedMarker,
  loadSources,
  validateSourceNames,
  verifyBundleBuffer,
} from "./candidate-lib.mjs";

const { sources, byVersion, names } = loadSources();
const base = buildBundle("ALL").buffer;
const beginPrefix = Buffer.from("-- NABTA-CANDIDATE-BEGIN: ", "ascii");
const endPrefix = Buffer.from("-- NABTA-CANDIDATE-END: ", "ascii");
const phasePrefix = Buffer.from("-- NABTA-CANDIDATE-PHASE: ", "ascii");
const headerEnd = base.indexOf(phasePrefix);

function find(buffer, needle, from = 0) {
  const index = buffer.indexOf(needle, from);
  if (index < 0) throw new Error(`missing ${needle.toString()}`);
  return index;
}

function lineEnd(buffer, from) {
  return find(buffer, Buffer.from("\n"), from);
}

function sectionRange(buffer, index) {
  const begin = find(buffer, beginPrefix, index);
  const beginLineEnd = lineEnd(buffer, begin);
  const header = buffer.subarray(begin, beginLineEnd).toString("utf8");
  const match = /BYTES: (\d+)$/.exec(header);
  const length = Number(match[1]);
  const bodyStart = beginLineEnd + 1;
  const bodyEnd = bodyStart + length;
  const endMarker = Buffer.from(`\n-- NABTA-CANDIDATE-END: ${header.match(/BEGIN: (\S+) BYTES/)[1]}\n`);
  const end = bodyEnd + endMarker.length;
  return { begin, bodyStart, bodyEnd, end };
}

function expectFailure(description, candidate) {
  const result = verifyBundleBuffer(candidate, "ALL", sources, byVersion);
  if (result.failures.length === 0) throw new Error(`${description}: verifier unexpectedly PASSed`);
  return `${description}: ${result.failures[0]}`;
}

function expectSourceNamesFailure(description, candidateNames) {
  const result = validateSourceNames(candidateNames);
  if (result.failures.length === 0) throw new Error(`${description}: source validation unexpectedly PASSed`);
  return `${description}: ${result.failures[0]}`;
}

const results = [];
const first = sectionRange(base, headerEnd);
const second = sectionRange(base, first.end);

results.push(expectFailure(
  "01 executable SQL between sections",
  Buffer.concat([base.subarray(0, first.end), Buffer.from("select 1;\n"), base.subarray(first.end)]),
));

results.push(expectFailure(
  "02 executable SQL before first section",
  Buffer.concat([base.subarray(0, headerEnd), Buffer.from("select 1;\n"), base.subarray(headerEnd)]),
));

results.push(expectFailure(
  "03 executable SQL after last section",
  Buffer.concat([base, Buffer.from("select 1;\n")]),
));

results.push(expectFailure(
  "04 remove one section",
  Buffer.concat([base.subarray(0, headerEnd), base.subarray(first.end)]),
));

results.push(expectFailure(
  "05 duplicate a section",
  Buffer.concat([base.subarray(0, first.end), base.subarray(headerEnd, first.end), base.subarray(first.end)]),
));

results.push(expectFailure(
  "06 reorder two sections",
  Buffer.concat([
    base.subarray(0, headerEnd),
    base.subarray(first.end, second.end),
    base.subarray(headerEnd, first.end),
    base.subarray(second.end),
  ]),
));

const changed = Buffer.from(base);
changed[first.bodyStart + 10] ^= 0x01;
results.push(expectFailure("07 change one source body byte", changed));

const truncated = Buffer.concat([
  base.subarray(0, first.bodyEnd - 1),
  base.subarray(first.bodyEnd),
]);
results.push(expectFailure("08 truncate source body", truncated));

const beginLine = base.subarray(first.begin, first.bodyStart - 1).toString("utf8");
const increased = Buffer.from(base.toString("latin1"), "latin1");
const incLine = beginLine.replace(/BYTES: (\d+)/, (_, n) => `BYTES: ${Number(n) + 1}`);
increased.write(incLine, first.begin, "latin1");
results.push(expectFailure("09 increase declared byte length", increased));

const decreased = Buffer.from(base.toString("latin1"), "latin1");
const decLine = beginLine.replace(/BYTES: (\d+)/, (_, n) => `BYTES: ${Number(n) - 1}`);
decreased.write(decLine, first.begin, "latin1");
results.push(expectFailure("10 decrease declared byte length", decreased));

const replaced = names.map((name) => name.replace("0001_", "0099_"));
results.push(expectSourceNamesFailure("11 replace 0001 with 0099", replaced));

const duplicatedNames = names.map((name) =>
  name.includes("0002_") ? name.replace("0002_", "0001_") : name,
);
results.push(expectSourceNamesFailure("12 duplicate numeric version", duplicatedNames));

const unexpectedNames = [...names, "202611019999_extra.sql"];
results.push(expectSourceNamesFailure("13 unexpected source version", unexpectedNames));

const missingNames = names.filter((name) => !name.includes("0001_"));
results.push(expectSourceNamesFailure("14 remove expected source", missingNames));

const markerLikeSource = Buffer.from("select 1; -- NABTA-CANDIDATE-BEGIN: fake BYTES: 1\n");
const markerLikeCandidate = Buffer.concat([
  base.subarray(0, first.bodyStart),
  markerLikeSource,
  base.subarray(first.bodyEnd),
]);
results.push(expectFailure("15 marker-like source body", markerLikeCandidate));

if (!hasReservedMarker(Buffer.from("-- NABTA-CANDIDATE-BEGIN: fake\n"))) {
  throw new Error("15 generator collision guard did not detect marker-like text");
}

for (const result of results) console.log(`FAIL-EXPECTED ${result}`);
console.log(`NEGATIVE TESTS: ${results.length} / 15 passed as expected failures`);
if (results.length !== 15) process.exit(1);
