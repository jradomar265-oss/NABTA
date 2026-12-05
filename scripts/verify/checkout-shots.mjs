// Screenshots of the NABTA payment page (/school/subscription/checkout) on the demo stack.
// Paddle's frame cannot load with the invented demo keys, so this checks NABTA's own layout.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { browser } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/checkout/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const SCHOOL = "d0000000-0000-4000-8000-000000000101";

const b = await browser();
await b.login("owner");
for (const [w, h, tag] of [[1440, 1000, "desktop"], [390, 844, "phone"]]) {
  await b.size(w, h);
  await b.go(`/school/subscription/checkout?school=${SCHOOL}&plan=growth&period=annual`);
  await new Promise((r) => setTimeout(r, 2500));
  const overflow = await b.eval("document.documentElement.scrollWidth > window.innerWidth + 1");
  console.log(tag, "url:", await b.eval("location.pathname"), "overflow:", overflow);
  console.log(tag, "text:", (await b.eval("document.querySelector('main')?.innerText ?? document.body.innerText")).replace(/\s+/g, " ").slice(0, 600));
  await b.shot(`${OUT}growth-annual-${tag}.png`, { full: true });
}
await b.close?.();
process.exit(0);
