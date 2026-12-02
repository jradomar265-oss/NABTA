import { join } from "node:path";

import { ALL_IDS, PENDING_IDS, REVIEW, loadSources, verifyFile } from "./candidate-lib.mjs";

const { sources, byVersion } = loadSources();

const all = verifyFile(join(REVIEW, "ALL_MIGRATIONS.candidate.sql"), "ALL", sources, byVersion);
const pending = verifyFile(join(REVIEW, "PENDING_MIGRATIONS.candidate.sql"), "PENDING", sources, byVersion);
const failures = [...all.failures, ...pending.failures];

console.log(`ALL expected=${ALL_IDS.length} sections=${all.sectionCount}`);
console.log(`PENDING expected=${PENDING_IDS.length} sections=${pending.sectionCount}`);

for (const failure of failures) console.error(failure);
console.log(`ALL failures: ${all.failures.length}`);
console.log(`PENDING failures: ${pending.failures.length}`);
console.log(`VERDICT ${failures.length === 0 ? "PASS" : "FAIL"}`);
if (failures.length > 0) process.exit(1);
