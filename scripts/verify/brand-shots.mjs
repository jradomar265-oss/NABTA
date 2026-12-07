// The wordmark per language: NABTA in English, نَبْتَة in Arabic, on the student and teacher screens.
// Usage: node scripts/verify/brand-shots.mjs (against the demo server)
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/brand/", import.meta.url));
const b = await browser();
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(ok ? "PASS" : "FAIL", name, detail ? `| ${detail}` : ""); };
await b.size(1440, 900);
for (const [role, path] of [["student", "/student"], ["teacher", "/teacher"]]) {
  for (const [locale, word] of [["en", "NABTA"], ["ar", "نَبْتَة"]]) {
    await b.login(role, { locale });
    await b.go(path, 1500);
    await wait(500);
    const header = await b.eval(`(() => { const t = document.body.innerText; return { title: document.title, has: t.includes(${JSON.stringify(word)}) }; })()`);
    check(`${role} ${locale}: the wordmark reads ${word}`, header.has, header.title);
    await b.shot(`${OUT}${role}-${locale}.png`);
  }
}
console.log("errors:", b.errors.length ? b.errors.join(" / ").slice(0, 400) : "none");
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
await b.close();
process.exit(failed ? 1 : 0);
