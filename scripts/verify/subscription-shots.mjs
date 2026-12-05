// Screenshots of the subscription page before and after a (signed, invented) Paddle event.
// Needs demo.mjs running with DEMO_PADDLE=1 on a fresh database.
import { createHmac } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { browser } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/subscription/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const APP = "http://127.0.0.1:3100", DB = "http://127.0.0.1:54999", SECRET = "pdl_ntfset_testsecret";
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const svc = { apikey: "demo-service-key", authorization: "Bearer demo-service-key", "content-type": "application/json" };

const b = await browser();
await b.login("owner");
const errors = [];

async function capture(name) {
  for (const [w, h, tag] of [[1440, 1000, "desktop"], [390, 844, "phone"]]) {
    await b.size(w, h);
    await b.go(`/school/subscription?school=${SCHOOL}`);
    const overflow = await b.eval("document.documentElement.scrollWidth > window.innerWidth + 1");
    if (overflow) errors.push(`${name} ${tag}: horizontal overflow`);
    await b.shot(`${OUT}${name}-${tag}.png`, { full: true });
  }
  return b.eval("document.body.innerText");
}

const before = await capture("1-no-subscription");
console.log("before:", ["Choose a plan", "Subscribe to Core", "Subscribe to Growth", "Pilot, set by NABTA"].map((x) => `${x}=${before.includes(x)}`).join(" "));

await fetch(`${DB}/rest/v1/rpc/billing_link_customer`, { method: "POST", headers: svc, body: JSON.stringify({ p_school_id: SCHOOL, p_customer_id: "ctm_shots" }) });
const now = new Date();
const body = JSON.stringify({
  event_id: "evt_shots1", event_type: "subscription.created", occurred_at: now.toISOString(), notification_id: "ntf_x",
  data: {
    id: "sub_shots", status: "active", customer_id: "ctm_shots", custom_data: { school_id: SCHOOL }, scheduled_change: null,
    current_billing_period: { starts_at: now.toISOString(), ends_at: new Date(+now + 30 * 864e5).toISOString() },
    items: [{ price: { id: "pri_growthmonthly" }, quantity: 1 }],
  },
});
const ts = Math.floor(Date.now() / 1000);
const r = await fetch(`${APP}/api/paddle/webhook`, { method: "POST", headers: { "content-type": "application/json", "paddle-signature": `ts=${ts};h1=${createHmac("sha256", SECRET).update(`${ts}:${body}`).digest("hex")}` }, body });
console.log("webhook:", r.status, await r.text());

const after = await capture("2-growth-active");
console.log("after:", ["Change plan", "Current plan", "Upgrade to Scale", "Smaller than your plan", "Renews on", "Cancel the subscription"].map((x) => `${x}=${after.includes(x)}`).join(" "));
await b.size(1440, 1000);
await b.go(`/school/subscription?school=${SCHOOL}`);
const pressed = () => b.eval(`[...document.querySelectorAll('[aria-label="Billing period"] button')].map(x => x.innerText.split('\\n')[0] + '=' + x.getAttribute('aria-pressed')).join(' ')`);
console.log("toggle at load:", await pressed());
await b.eval(`[...document.querySelectorAll('[aria-label="Billing period"] button')][1].click()`);
await new Promise((r) => setTimeout(r, 400));
const annual = await b.eval("document.body.innerText");
console.log("after Annual click:", await pressed(), ["$2,290", "/ year", "You save $458 a year", "Switch to yearly"].map((x) => `${x}=${annual.includes(x)}`).join(" "));
await b.shot(`${OUT}3-annual-desktop.png`, { full: true });
console.log(errors.length ? errors.join("\n") : "no overflow");
await b.close?.();
process.exit(0);
