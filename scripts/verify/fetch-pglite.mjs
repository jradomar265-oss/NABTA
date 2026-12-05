import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const out = process.argv[2];
const meta = await (await fetch("https://registry.npmjs.org/@electric-sql/pglite/0.6.1")).json();
const buf = Buffer.from(await (await fetch(meta.dist.tarball)).arrayBuffer());
const actual = "sha512-" + createHash("sha512").update(buf).digest("base64");
if (actual !== meta.dist.integrity) {
  console.error("INTEGRITY MISMATCH", actual, meta.dist.integrity);
  process.exit(1);
}
writeFileSync(out, buf);
console.log("ok", (buf.length / 1048576).toFixed(1), "MB", "integrity verified");
