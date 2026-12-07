// Finds user-facing English that is not in a catalogue, and physical left/right classes.
// Heuristic: it reports candidates; a line ending in `// i18n-ignore` (or containing
// `i18n-ignore` in a JSX comment) is skipped on purpose.
// Usage:
//   node scripts/verify/i18n-scan.mjs                 summary per file
//   node scripts/verify/i18n-scan.mjs src/app/student list every finding under a path
//   node scripts/verify/i18n-scan.mjs --json          machine-readable totals
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { REPO } from "./db.mjs";

const args = process.argv.slice(2);
const json = args.includes("--json");
const focus = args.find((a) => !a.startsWith("--"));
const SKIP_DIRS = new Set(["i18n", "node_modules", "vendor"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(full, out); }
    else if (/\.(tsx|ts)$/.test(name) && !/\.d\.ts$/.test(name)) out.push(full);
  }
  return out;
}

const WORDY = /[A-Za-z]{2,}/;
// Text between tags: >Some words<
const JSX_TEXT = />\s*([^<>{}]*[A-Za-z]{2,}[^<>{}]*?)\s*</g;
// Text-bearing attributes with a literal English value.
const ATTR = /\b(aria-label|title|placeholder|alt|label|description|subtitle|heading|caption|hint|note|text|message|emptyLabel|action)=["']([^"']*[A-Za-z]{2,}[^"']*)["']/g;
// Sentence-like string literals in code: start with a capital, contain a space and lowercase words.
const SENTENCE = /(["'`])([A-Z][a-z']*(?:[ ,.;:!?-]+[A-Za-z'%]+){1,}[^"'`]*?)\1/g;
const PHYSICAL = /(?<![\w-])(?:-?(?:ml|mr|pl|pr|left|right|rounded-[lr]|rounded-t[lr]|rounded-b[lr]|border-[lr]|scroll-m[lr]|scroll-p[lr])-[\w./[\]-]+|text-left|text-right|border-[lr](?![\w-])|float-(?:left|right))(?![\w-])/g;

const CODE_LINE = /^\s*(import |export \* |\/\/|\*|\/\*)|className=|console\.|"use (client|server)"|require\(|\.from\("|\.rpc\("|\.select\(|\.eq\(|\.order\(|new Error\(|throw new Error|raise exception|z\.(string|enum|literal)|process\.env|test\(|describe\(/;

const files = walk(join(REPO, "src"));
const report = [];
for (const file of files) {
  const rel = relative(REPO, file).replace(/\\/g, "/");
  if (focus && !rel.startsWith(focus.replace(/\\/g, "/"))) continue;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const text = [], physical = [];
  lines.forEach((line, i) => {
    if (line.includes("i18n-ignore")) return;
    const n = i + 1;
    for (const m of line.matchAll(PHYSICAL)) physical.push([n, m[0]]);
    if (CODE_LINE.test(line) && !/>[^<]*[A-Za-z]{2,}[^<]*</.test(line)) return;
    if (file.endsWith(".tsx")) {
      for (const m of line.matchAll(JSX_TEXT)) {
        const v = m[1].trim();
        if (WORDY.test(v) && !/^[\w.]+\(|=>|&&|\|\||^[a-z]+[A-Z]\w*$/.test(v) && !/^(NABTA|NABTA Axis|XP|AI|CSV|PDF|LTI|Paddle|Google|OK)$/.test(v)) text.push([n, v.slice(0, 90)]);
      }
      for (const m of line.matchAll(ATTR)) text.push([n, `${m[1]}="${m[2].slice(0, 80)}"`]);
    }
    if (/className=|href=|src=|import |from "/.test(line)) return;
    for (const m of line.matchAll(SENTENCE)) {
      const v = m[2];
      if (/^(NABTA|Paddle|Google|Content-Type|Bearer|Authorization)/.test(v) || /[{}<>]|\$\{/.test(v) && m[1] !== "`") continue;
      if (text.some(([ln, t]) => ln === n && t.includes(v.slice(0, 20)))) continue;
      text.push([n, v.slice(0, 90)]);
    }
  });
  if (text.length || physical.length) report.push({ file: rel, text, physical });
}

const totals = { files: report.length, text: report.reduce((s, r) => s + r.text.length, 0), physical: report.reduce((s, r) => s + r.physical.length, 0) };
if (json) { console.log(JSON.stringify({ totals, files: report.map((r) => ({ file: r.file, text: r.text.length, physical: r.physical.length })) })); process.exit(0); }
for (const r of report.sort((a, b) => b.text.length - a.text.length)) {
  console.log(`${String(r.text.length).padStart(4)} text  ${String(r.physical.length).padStart(3)} dir  ${r.file}`);
  if (focus) {
    for (const [n, v] of r.text) console.log(`        ${n}: ${v}`);
    for (const [n, v] of r.physical) console.log(`        ${n}: [dir] ${v}`);
  }
}
console.log(`\n${totals.text} text candidates and ${totals.physical} physical direction classes in ${totals.files} files`);
