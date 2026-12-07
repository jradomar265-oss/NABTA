// End to end: a downgrade arrives from Paddle as a signed webhook, and the school portal and teacher
// home show it. Needs a fresh demo server with DEMO_PADDLE=1 and DEMO_CLOCK=1. Invented data and keys.
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import { browser, cookie, wait } from "./cdp.mjs";

const APP = "http://127.0.0.1:3100", DB = "http://127.0.0.1:54999", SECRET = "pdl_ntfset_testsecret";
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const TEACHER = "d0000000-0000-4000-8000-000000000003";
const OUT = fileURLToPath(new URL("./out/overage/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const svc = { apikey: "demo-service-key", authorization: "Bearer demo-service-key", "content-type": "application/json" };
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, typeof detail === "string" ? detail : JSON.stringify(detail)]);

const sign = (body, ts = Math.floor(Date.now() / 1000)) => `ts=${ts};h1=${createHmac("sha256", SECRET).update(`${ts}:${body}`).digest("hex")}`;
const send = async (event) => {
  const body = JSON.stringify(event);
  const r = await fetch(APP + "/api/paddle/webhook", { method: "POST", headers: { "content-type": "application/json", "paddle-signature": sign(body) }, body });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const asUser = (user) => ({ apikey: "demo-anon-key", authorization: `Bearer ${JSON.parse(Buffer.from(cookie(user).slice(7), "base64url")).access_token}`, "content-type": "application/json" });
const sub = (price) => ({
  id: "sub_ovr1", status: "active", customer_id: "ctm_ovr1", custom_data: { school_id: SCHOOL },
  current_billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" }, scheduled_change: null,
  items: [{ price: { id: price }, quantity: 1 }],
});
const ev = (n, type, data) => ({ event_id: `evt_ovr${n}`, event_type: type, occurred_at: new Date(Date.now() + n * 1000).toISOString(), notification_id: "ntf_x", data });
const status = async () => (await (await fetch(`${DB}/rest/v1/rpc/school_plan_status`, { method: "POST", headers: asUser("owner"), body: JSON.stringify({ p_school_id: SCHOOL }) })).json())[0];

// ---------------------------------------------------------------- Scale, then 6 classes, then Paddle downgrades to Core
await fetch(`${DB}/rest/v1/rpc/billing_link_customer`, { method: "POST", headers: svc, body: JSON.stringify({ p_school_id: SCHOOL, p_customer_id: "ctm_ovr1" }) });
check("Scale subscription applied", (await send(ev(1, "subscription.created", sub("pri_scaleannual")))).body?.outcome === "applied");
for (let i = 1; i <= 4; i++) {
  const r = await fetch(`${DB}/rest/v1/classrooms`, { method: "POST", headers: asUser("owner"), body: JSON.stringify({ school_id: SCHOOL, teacher_id: TEACHER, name: `Extra class ${i}` }) });
  if (r.status >= 300) check(`extra class ${i} created`, false, await r.text());
}
check("within Scale with 6 classes", (await status())?.over === false);
const down = await send(ev(2, "subscription.updated", sub("pri_coreannual")));
check("Paddle downgrade to Core: webhook 200 applied", down.status === 200 && down.body?.outcome === "applied", down.body);
const s1 = await status();
check("school marked over Core: 6 of 5 classes, not restricted yet", s1?.over === true && s1.classes === 6 && s1.max_classes === 5 && s1.restricted === false, s1);

const b = await browser();
const text = () => b.eval("document.body.innerText");
const go = async (url) => { await b.go(url, 1500); for (let i = 0; i < 80 && (await text()).includes("Loading NABTA"); i++) await wait(250); await wait(300); };
for (const [w, h, scale, tag] of [[1440, 1000, 1, "desktop"], [390, 844, 2, "phone"]]) {
  await b.size(w, h, scale);
  await b.login("owner");
  await go(`/school?school=${SCHOOL}`);
  await b.shot(`${OUT}school-grace-${tag}.png`, { full: true });
  if (tag === "desktop") {
    const body = await text();
    check("owner overview: notice names the plan and the overage", body.includes("The school is above its Core plan") && body.includes("6 open classes; the plan allows 5."));
    check("owner overview: says when the restriction starts, and that nothing is deleted", /From \d+ \w+ \d{4}, teachers will not be able to/.test(body) && body.includes("nothing is deleted"));
    await go(`/school/teachers?school=${SCHOOL}`);
    check("the notice is on other school pages too", (await text()).includes("The school is above its Core plan"));
    await b.login("teacher");
    await go("/teacher");
    check("teacher: no notice during the grace period", !(await text()).includes("above its plan"));
  }
}

// ---------------------------------------------------------------- grace period over
await fetch(`${DB}/__verify/age-overage`, { method: "POST", headers: svc, body: JSON.stringify({ school_id: SCHOOL }) });
check("after grace: status restricted", (await status())?.restricted === true);
for (const [w, h, scale, tag] of [[1440, 1000, 1, "desktop"], [390, 844, 2, "phone"]]) {
  await b.size(w, h, scale);
  await b.login("owner");
  await go(`/school?school=${SCHOOL}`);
  await b.shot(`${OUT}school-restricted-${tag}.png`, { full: true });
  if (tag === "desktop") check("owner: notice says teachers cannot start new work since the date", /Since \d+ \w+ \d{4}, teachers cannot assign lessons/.test(await text()));
  await b.login("teacher");
  await go("/teacher");
  await b.shot(`${OUT}teacher-restricted-${tag}.png`, { full: true });
  if (tag === "desktop") check("teacher: told why, and that students keep their work", (await text()).includes("is above its plan") && (await text()).includes("Your students keep everything they have"));
}
const assign = await fetch(`${DB}/rest/v1/lesson_assignments`, { method: "POST", headers: asUser("teacher"), body: JSON.stringify({ lesson_id: (await (await fetch(`${DB}/rest/v1/lessons?select=id&limit=1`, { headers: asUser("teacher") })).json())[0].id, classroom_id: "d0000000-0000-4000-8000-000000000201" }) });
check("after grace: the database refuses a new assignment", assign.status >= 400 && (await assign.text()).includes("over its plan limits"), String(assign.status));

// ---------------------------------------------------------------- the owner archives one class
const classes = await (await fetch(`${DB}/rest/v1/classrooms?select=id&name=eq.Extra%20class%204`, { headers: asUser("owner") })).json();
const archive = await fetch(`${DB}/rest/v1/classrooms?id=eq.${classes[0]?.id}`, { method: "PATCH", headers: asUser("owner"), body: JSON.stringify({ archived_at: new Date().toISOString() }) });
check("owner archives one class", archive.status < 300, String(archive.status));
const s3 = await status();
check("within Core again: mark cleared, not restricted", s3?.over === false && s3.restricted === false && s3.over_limit_since === null, s3);
await b.size(1440, 1000, 1);
await b.login("owner");
await go(`/school?school=${SCHOOL}`);
check("owner: notice gone", !(await text()).includes("above its Core plan"));
await b.login("teacher");
await go("/teacher");
check("teacher: notice gone", !(await text()).includes("above its plan"));

console.log("browser errors:", b.errors.length ? b.errors.join(" / ").slice(0, 400) : "none");
await b.close();
let failed = 0;
for (const [s, name, detail] of results) { if (s === "FAIL") failed++; console.log(`${s}  ${name}${s === "FAIL" ? `  (${detail})` : ""}`); }
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
