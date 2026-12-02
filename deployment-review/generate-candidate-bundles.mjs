import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { ALL_IDS, PENDING_IDS, REVIEW, buildBundle } from "./candidate-lib.mjs";

const all = buildBundle("ALL");
const pending = buildBundle("PENDING");

if (all.names.length !== ALL_IDS.length) throw new Error("ALL selection count mismatch");
if (pending.names.length !== PENDING_IDS.length) throw new Error("PENDING selection count mismatch");

writeFileSync(join(REVIEW, "ALL_MIGRATIONS.candidate.sql"), all.buffer);
writeFileSync(join(REVIEW, "PENDING_MIGRATIONS.candidate.sql"), pending.buffer);

console.log(`ALL sources: ${all.names.length}`);
console.log(`PENDING sources: ${pending.names.length}`);
console.log(`ALL first/last: ${all.names[0]} / ${all.names[all.names.length - 1]}`);
console.log(`PENDING first/last: ${pending.names[0]} / ${pending.names[pending.names.length - 1]}`);
