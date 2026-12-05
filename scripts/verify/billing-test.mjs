// Paddle webhook + billing schema checks against the local demo backend (invented data, fake keys).
import { createHmac } from "node:crypto";
import { cookie } from "./cdp.mjs";

const APP = "http://127.0.0.1:3100", DB = "http://127.0.0.1:54999", SECRET = "pdl_ntfset_testsecret";
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const svc = { apikey: "demo-service-key", authorization: "Bearer demo-service-key", "content-type": "application/json" };
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, typeof detail === "string" ? detail : JSON.stringify(detail)]);

const sign = (body, ts = Math.floor(Date.now() / 1000), secret = SECRET) => `ts=${ts};h1=${createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex")}`;
async function send(event, { signature, raw } = {}) {
  const body = raw ?? JSON.stringify(event);
  const r = await fetch(APP + "/api/paddle/webhook", { method: "POST", headers: { "content-type": "application/json", ...(signature === null ? {} : { "paddle-signature": signature ?? sign(body) }) }, body });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const rpc = async (name, args) => { const r = await fetch(`${DB}/rest/v1/rpc/${name}`, { method: "POST", headers: svc, body: JSON.stringify(args) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const asUser = (user) => {
  const session = JSON.parse(Buffer.from(cookie(user).slice(7), "base64url"));
  return { apikey: "demo-anon-key", authorization: `Bearer ${session.access_token}` };
};
const plan = async () => (await rpc("school_overview_service_probe", {})) && null;
async function schoolPlan() {
  // read school_plans through the owner's own overview RPC
  const r = await fetch(`${DB}/rest/v1/rpc/school_overview`, { method: "POST", headers: { ...asUser("owner"), "content-type": "application/json" }, body: JSON.stringify({ p_school_id: SCHOOL }) });
  const row = (await r.json())[0];
  return { plan: row?.plan, period: row?.billing_period, until: row?.valid_until, active: row?.plan_active };
}
const sub = (over = {}) => ({
  id: "sub_test1", status: "active", customer_id: "ctm_test1", custom_data: { school_id: SCHOOL },
  current_billing_period: { starts_at: "2026-12-05T00:00:00Z", ends_at: "2027-01-05T00:00:00Z" }, scheduled_change: null,
  items: [{ price: { id: "pri_growthmonthly" }, quantity: 1 }], ...over,
});
const ev = (id, type, at, data) => ({ event_id: id, event_type: type, occurred_at: at, notification_id: "ntf_x", data });

// --- signature and shape
check("missing signature -> 401", (await send(ev("evt_a1", "subscription.created", "2026-12-05T10:00:00Z", sub()), { signature: null })).status === 401);
check("wrong secret -> 401", (await send(ev("evt_a2", "subscription.created", "2026-12-05T10:00:00Z", sub()), { signature: sign("x", undefined, "other") })).status === 401);
const tampered = JSON.stringify(ev("evt_a3", "subscription.created", "2026-12-05T10:00:00Z", sub()));
check("body changed after signing -> 401", (await send(null, { raw: tampered.replace("growth", "scale"), signature: sign(tampered) })).status === 401);
const oldBody = JSON.stringify(ev("evt_a4", "subscription.created", "2026-12-05T10:00:00Z", sub()));
check("signature older than 5 min -> 401", (await send(null, { raw: oldBody, signature: sign(oldBody, Math.floor(Date.now() / 1000) - 600) })).status === 401);
check("malformed JSON (signed) -> 400", (await send(null, { raw: "{not json" })).status === 400);
check("missing fields (signed) -> 400", (await send({ event_type: "subscription.created", data: {} })).status === 400);

// --- customer not linked yet: Paddle must retry
check("unknown customer -> 500 (retry)", (await send(ev("evt_b1", "subscription.created", "2026-12-05T10:00:00Z", sub()))).status === 500);

// --- link customer (what startCheckout does), only as service role
const anonLink = await fetch(`${DB}/rest/v1/rpc/billing_link_customer`, { method: "POST", headers: { ...asUser("owner"), "content-type": "application/json" }, body: JSON.stringify({ p_school_id: SCHOOL, p_customer_id: "ctm_test1" }) });
check("owner cannot call billing_link_customer directly", anonLink.status >= 400, String(anonLink.status));
check("server links the customer", (await rpc("billing_link_customer", { p_school_id: SCHOOL, p_customer_id: "ctm_test1" })).status < 300);
check("a second, different customer is refused", (await rpc("billing_link_customer", { p_school_id: SCHOOL, p_customer_id: "ctm_other" })).status >= 400);

// --- lifecycle
let r = await send(ev("evt_c1", "subscription.created", "2026-12-05T10:00:00Z", sub()));
let p = await schoolPlan();
check("subscription.created applied", r.status === 200 && r.body.outcome === "applied", r.body);
check("plan synced: growth monthly until period end", p.plan === "growth" && p.period === "monthly" && p.until?.startsWith("2027-01-05") && p.active, p);
r = await send(ev("evt_c1", "subscription.created", "2026-12-05T10:00:00Z", sub()));
check("same event again -> duplicate, no change", r.status === 200 && r.body.outcome === "duplicate", r.body);
r = await send(ev("evt_c2", "subscription.updated", "2026-12-05T12:00:00Z", sub({ items: [{ price: { id: "pri_scaleannual" }, quantity: 1 }], current_billing_period: { starts_at: "2026-12-05T00:00:00Z", ends_at: "2027-12-05T00:00:00Z" } })));
p = await schoolPlan();
check("upgrade to scale annual applied", r.body?.outcome === "applied" && p.plan === "scale" && p.period === "annual", p);
r = await send(ev("evt_c3", "subscription.updated", "2026-12-05T11:00:00Z", sub({ items: [{ price: { id: "pri_coremonthly" }, quantity: 1 }] })));
p = await schoolPlan();
check("older event delivered late -> stale, plan unchanged", r.body?.outcome === "stale" && p.plan === "scale", { r: r.body, p });
r = await send(ev("evt_c4", "subscription.past_due", "2026-12-05T13:00:00Z", sub({ status: "past_due", items: [{ price: { id: "pri_scaleannual" }, quantity: 1 }], current_billing_period: { starts_at: "2026-12-05T00:00:00Z", ends_at: "2027-12-05T00:00:00Z" } })));
p = await schoolPlan();
check("past_due keeps plan with 7-day grace", r.body?.outcome === "applied" && p.until?.startsWith("2027-12-12") && p.active, p);
r = await send(ev("evt_c5", "subscription.updated", "2026-12-05T14:00:00Z", sub({ items: [{ price: { id: "pri_unknown" }, quantity: 1 }] })));
check("unknown price -> 400", r.status === 400, r.body);
r = await send(ev("evt_c6", "subscription.updated", "2026-12-05T14:00:00Z", sub({ custom_data: { school_id: "d0000000-0000-4000-8000-000000000999" } })));
check("custom_data naming another school -> 400", r.status === 400, r.body);
r = await send(ev("evt_c7", "subscription.canceled", "2026-12-05T15:00:00Z", sub({ status: "canceled", current_billing_period: null, items: [{ price: { id: "pri_scaleannual" }, quantity: 1 }] })));
p = await schoolPlan();
check("canceled -> plan no longer active (members keep access)", r.body?.outcome === "applied" && p.active === false, p);

r = await send(ev("evt_t1", "transaction.completed", "2026-12-05T10:00:01Z", { id: "txn_1", customer_id: "ctm_test1", subscription_id: "sub_test1", status: "completed" }));
check("transaction.completed logged", r.body?.outcome === "logged", r.body);
r = await send(ev("evt_t1", "transaction.completed", "2026-12-05T10:00:01Z", { id: "txn_1", customer_id: "ctm_test1", subscription_id: "sub_test1", status: "completed" }));
check("transaction.completed duplicate", r.body?.outcome === "duplicate", r.body);
r = await send(ev("evt_t2", "transaction.payment_failed", "2026-12-05T10:00:02Z", { id: "txn_2", customer_id: "ctm_test1", subscription_id: "sub_test1", status: "past_due" }));
check("transaction.payment_failed logged", r.body?.outcome === "logged", r.body);
r = await send(ev("evt_o1", "customer.updated", "2026-12-05T10:00:03Z", { id: "ctm_test1" }));
check("other event types acknowledged, ignored", r.status === 200 && r.body?.outcome === "ignored", r.body);

// --- who can read billing data (RLS)
const read = async (user, table) => { const x = await fetch(`${DB}/rest/v1/${table}?select=*`, { headers: asUser(user) }); return { status: x.status, rows: x.status === 200 ? (await x.json()).length : null }; };
const o = await read("owner", "billing_subscriptions");
check("owner reads own subscription", o.rows === 1, o);
const t = await read("teacher", "billing_subscriptions");
check("plain teacher member reads none", t.rows === 0 || t.status >= 400, t);
const s = await read("student", "billing_subscriptions");
check("student reads none", s.rows === 0 || s.status >= 400, s);
const e = await read("owner", "billing_events");
check("nobody reads the event log via API", e.status >= 400 || e.rows === 0, e);
const c = await read("owner", "billing_customers");
check("billing_customers not readable via API", c.status >= 400 || c.rows === 0, c);
const w = await fetch(`${DB}/rest/v1/billing_subscriptions`, { method: "POST", headers: { ...asUser("owner"), "content-type": "application/json" }, body: JSON.stringify({ school_id: SCHOOL }) });
check("owner cannot write subscriptions directly", w.status >= 400, String(w.status));
const ap = await fetch(`${DB}/rest/v1/rpc/billing_apply_subscription`, { method: "POST", headers: { ...asUser("owner"), "content-type": "application/json" }, body: JSON.stringify({}) });
check("owner cannot call billing_apply_subscription", ap.status >= 400, String(ap.status));

for (const x of results) console.log(x.join("  "));
console.log(`${results.filter((x) => x[0] === "PASS").length}/${results.length} passed`);
