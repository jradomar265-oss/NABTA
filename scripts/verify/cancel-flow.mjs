// Cancel flow check against the local demo backend (invented data, fake Paddle keys).
// The last step reaches Paddle with a fake key, so a refusal there is the expected end.
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const APP = "http://127.0.0.1:3100", DB = "http://127.0.0.1:54999", SCHOOL = "d0000000-0000-4000-8000-000000000101";
const OUT = fileURLToPath(new URL("./out/cancel/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const svc = { apikey: "demo-service-key", authorization: "Bearer demo-service-key", "content-type": "application/json" };
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);

// A subscription for the demo school, the way Paddle's webhook makes one.
await fetch(`${DB}/rest/v1/rpc/billing_link_customer`, { method: "POST", headers: svc, body: JSON.stringify({ p_school_id: SCHOOL, p_customer_id: "ctm_cancel" }) });
const body = JSON.stringify({ event_id: "evt_cancel1", event_type: "subscription.created", occurred_at: new Date().toISOString(), notification_id: "ntf_c", data: {
  id: "sub_cancel", status: "active", customer_id: "ctm_cancel", custom_data: { school_id: SCHOOL }, scheduled_change: null,
  current_billing_period: { starts_at: "2026-12-05T00:00:00Z", ends_at: "2027-01-05T00:00:00Z" }, items: [{ price: { id: "pri_growthmonthly" }, quantity: 1 }] } });
const ts = Math.floor(Date.now() / 1000);
const hook = await fetch(APP + "/api/paddle/webhook", { method: "POST", body, headers: { "content-type": "application/json", "paddle-signature": `ts=${ts};h1=${createHmac("sha256", "pdl_ntfset_testsecret").update(`${ts}:${body}`).digest("hex")}` } });
check("demo subscription created", hook.status === 200, String(hook.status));

const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");
const path = () => t("location.pathname + location.search");
await b.size(1440, 1000);
await b.login("owner");

await b.go(`/school/settings?school=${SCHOOL}`);
let page = await text();
check("settings shows the subscription", page.includes("Growth plan, monthly") && page.includes("Cancel the subscription"));
await b.shot(OUT + "settings.png", { full: true });

await b.go(`/school/subscription?school=${SCHOOL}`);
check("subscription page has no one-click cancel", !(await text()).includes("Cancel at the end of the period"));

await b.go(`/school/settings/cancel?school=${SCHOOL}`);
page = await text();
check("step 1 lists what is lost", page.includes("would lose") && page.includes("Nobody new can join") && page.includes("Keep my Growth plan"));
await b.shot(OUT + "step1.png", { full: true });

await b.go(`/school/settings/cancel?school=${SCHOOL}&step=2`);
check("step 2 asks why", (await text()).includes("Why is the school leaving?"));
await b.shot(OUT + "step2.png", { full: true });
await t(`(()=>{document.querySelector('input[value=price]').click();document.querySelector('form[method=get]').requestSubmit()})()`);
await wait(2000);
page = await text();
check("step 3 shows the yearly offer for 'too expensive'", page.includes("Yearly billing costs less"), await path());
await b.shot(OUT + "step3.png", { full: true });

const submit = (name) => t(`(()=>{const f=[...document.forms].find(f=>f.querySelector('[name=confirmName]'));
  f.querySelector('[name=confirmName]').value=${JSON.stringify(name)};f.querySelector('[name=understood]').checked=true;f.requestSubmit()})()`);
await submit("Wrong School");
await wait(2500);
page = await text();
check("wrong name is refused", page.includes("does not match the school name"), (await path()).slice(0, 120));

await submit("al noor school");
await wait(3000);
page = await text();
check("right name (any case) reaches Paddle (fake key -> refused)", /Paddle refused|could not be sent/.test(page), page.match(/[^\n]*(Paddle|cancel)[^\n]*/i)?.[0] ?? "");

await b.size(390, 844, 2);
await b.go(`/school/settings/cancel?school=${SCHOOL}&step=3&reason=not_used`);
check("phone: no horizontal overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.shot(OUT + "phone-step3.png");

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
for (const r of results) console.log(r.join("  "));
