// Landing page screenshots in English and Arabic, desktop and phone, against the demo server.
// Usage: node scripts/verify/landing-shots.mjs
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/landing/", import.meta.url));
const b = await browser();
const results = [];
for (const [w, h, scale, tag] of [[1440, 1000, 1, "desktop"], [390, 844, 2, "phone"]]) {
  await b.size(w, h, scale);
  for (const locale of ["en", "ar"]) {
    await b.login(null, { locale });
    await b.go("/", 1500);
    await wait(500);
    await b.shot(`${OUT}landing-${locale}-${tag}.png`, { full: true });
    await b.eval(`document.getElementById("how").scrollIntoView()`);
    await wait(400);
    await b.shot(`${OUT}journey-${locale}-${tag}.png`);
    await b.eval(`document.querySelector("footer")?.scrollIntoView({ block: "end" })`);
    await wait(400);
    await b.shot(`${OUT}footer-${locale}-${tag}.png`);
    const l = await b.eval(`(() => { const h = document.documentElement; const steps = document.querySelectorAll("#how ol > li").length;
      return { title: document.title, lang: h.lang, dir: h.dir, overflow: h.scrollWidth - h.clientWidth, steps, order: [...document.querySelectorAll("main > section")].map((s) => s.id || "hero").join(",") }; })()`);
    results.push(`${locale} ${tag}: ${JSON.stringify(l)}`);
  }
}
console.log(results.join("\n"));
console.log("errors:", b.errors.length ? b.errors.join(" / ").slice(0, 400) : "none");
await b.close();
