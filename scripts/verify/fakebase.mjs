// Local stand-in for the Supabase HTTP API, backed by in-memory Postgres.
// Enough of PostgREST and GoTrue for this app. Local demo and tests only.
import http from "node:http";
import { freshDb } from "./db.mjs";
import { seedDemo } from "./demo-seed.mjs";

const PORT = 54999;
const SERVICE = "demo-service-key";
const db = await freshDb();
await seedDemo(db);
// DEMO_PLANS=1: start with individual plans already in use (banks approved, one step mastered, one flagged).
if (process.env.DEMO_PLANS === "1") await (await import("./plan-fixture.mjs")).seedPlanDemo(db);
// DEMO_AXIS_RESULT=1: an Axis run with a before/after result waiting to be saved (axis-result-fixture.mjs).
if (process.env.DEMO_AXIS_RESULT === "1") await (await import("./axis-result-fixture.mjs")).seedAxisResult(db);
// DEMO_JUDGE=1: also load the judge accounts and classes from pitch/judge-link/5-demo-data.sql, to rehearse the
// recording path locally. judge6 gets a fixed id, so the cdp.mjs login "judge6" works.
if (process.env.DEMO_JUDGE === "1") await (await import("./judge-fixture.mjs")).seedJudgeDemo(db);

let chain = Promise.resolve();
const lock = (fn) => (chain = chain.then(fn, fn)); // one connection, one request at a time

const fks = (await db.query(`select c.conrelid::regclass::text t, c.confrelid::regclass::text f,
  (select attname from pg_attribute where attrelid=c.conrelid and attnum=c.conkey[1]) col,
  (select attname from pg_attribute where attrelid=c.confrelid and attnum=c.confkey[1]) ref, array_length(c.conkey,1) n
  from pg_constraint c where contype='f' and connamespace='public'::regnamespace order by n`)).rows;
const pks = Object.fromEntries((await db.query(`select conrelid::regclass::text t,
  (select array_agg(attname::text) from pg_attribute where attrelid=conrelid and attnum=any(conkey)) c
  from pg_constraint where contype='p' and connamespace='public'::regnamespace`)).rows.map((r) => [r.t, r.c]));

const id = (s) => { if (!/^\w+$/.test(s)) throw Object.assign(new Error("bad identifier " + s), { code: "PGRST100" }); return `"${s}"`; };
const lit = (s) => `'${String(s).replaceAll("'", "''")}'`;

function splitTop(s) {
  const out = []; let depth = 0, quoted = false, cur = "";
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "(") depth++;
    if (!quoted && ch === ")") depth--;
    if (ch === "," && !depth && !quoted) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

let n = 0;
/** Returns the select list for `table` (aliased `a`) and any inner-join conditions. */
function selectList(table, a, spec) {
  const cols = [], inner = [], embeds = {};
  for (const raw of splitTop(spec.replace(/\s/g, "") || "*")) {
    const m = raw.match(/^(?:(\w+):)?(\w+)((?:!\w+)*)\((.*)\)$/);
    if (!m) {
      if (raw === "*") cols.push(`${a}.*`);
      else if (raw === "count") cols.push("count(*)::int as count");
      else { const [x, y] = raw.split(":"); cols.push(y ? `${a}.${id(y)} as ${id(x)}` : `${a}.${id(x)}`); }
      continue;
    }
    const [, alias, target, hints, sub] = m;
    const one = fks.find((f) => f.t === table && f.f === target);
    const many = one ? null : fks.find((f) => f.t === target && f.f === table);
    if (!one && !many) throw Object.assign(new Error(`no relationship ${table} -> ${target}`), { code: "PGRST200" });
    const e = `e${++n}`;
    const s = selectList(target, e, sub);
    const on = one ? `${e}.${id(one.ref)} = ${a}.${id(one.col)}` : `${e}.${id(many.col)} = ${a}.${id(many.ref)}`;
    const where = [on, ...s.inner].join(" and ");
    cols.push(one
      ? `(select row_to_json(j) from (select ${s.cols} from public.${id(target)} ${e} where ${where}) j) as ${id(alias ?? target)}`
      : `(select coalesce(json_agg(j),'[]') from (select ${s.cols} from public.${id(target)} ${e} where ${where}) j) as ${id(alias ?? target)}`);
    const isInner = hints.includes("!inner");
    embeds[alias ?? target] = { target, e, on, isInner };
    if (isInner) inner.push(`exists (select 1 from public.${id(target)} ${e} where ${on} /*${alias ?? target}*/)`);
  }
  return { cols: cols.join(", "), inner, embeds };
}

function condition(col, expr) {
  let [, op, val] = expr.match(/^(\w+)\.([\s\S]*)$/);
  if (op === "not") return `not (${condition(col, val)})`;
  const ops = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
  if (ops[op]) return `${col} ${ops[op]} ${lit(val)}`;
  if (op === "is") return `${col} is ${{ null: "null", true: "true", false: "false" }[val]}`;
  if (op === "in") {
    const items = splitTop(val.slice(1, -1)).map((v) => lit(v.replace(/^"|"$/g, "")));
    return items.length ? `${col} in (${items})` : "false";
  }
  if (op === "like" || op === "ilike") return `${col} ${op} ${lit(val.replaceAll("*", "%"))}`;
  if (op === "cs") return `${col} @> ${lit(val)}`;
  throw Object.assign(new Error("unsupported operator " + op), { code: "PGRST100" });
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
function filters(params, a, s) {
  const out = s.inner.slice();
  for (const [k, v] of params) {
    if (RESERVED.has(k)) continue;
    if (k === "or") { out.push("(" + splitTop(v.slice(1, -1)).map((p) => { const i = p.indexOf("."); return condition(`${a}.${id(p.slice(0, i))}`, p.slice(i + 1)); }).join(" or ") + ")"); continue; }
    if (k.includes(".")) {
      const [name, col] = k.split("."), em = s.embeds[name];
      if (em?.isInner) out.push(`exists (select 1 from public.${id(em.target)} ${em.e} where ${em.on} and ${condition(`${em.e}.${id(col)}`, v)})`);
      continue;
    }
    out.push(condition(`${a}.${id(k)}`, v));
  }
  return out.length ? " where " + out.join(" and ") : "";
}
function order(params, a) {
  const o = params.getAll("order").join(",");
  if (!o) return "";
  return " order by " + o.split(",").map((p) => { const [c, ...m] = p.split("."); return `${a}.${id(c)}${m.includes("desc") ? " desc" : ""}${m.includes("nullsfirst") ? " nulls first" : m.includes("nullslast") ? " nulls last" : ""}`; }).join(", ");
}
const page = (p) => (p.get("limit") ? ` limit ${+p.get("limit")}` : "") + (p.get("offset") ? ` offset ${+p.get("offset")}` : "");

async function rpc(name, args) {
  const f = (await db.query(`select p.proretset, t.typname, p.proargnames[1:p.pronargs] names,
    (select array_agg(format_type(x,null) order by o) from unnest(p.proargtypes::oid[]) with ordinality u(x,o)) types
    from pg_proc p join pg_type t on t.oid=p.prorettype where p.pronamespace='public'::regnamespace and p.proname=$1`, [name])).rows
    .find((r) => Object.keys(args).every((k) => (r.names ?? []).includes(k)));
  if (!f) throw Object.assign(new Error("function not found " + name), { code: "PGRST202", status: 404 });
  const keys = Object.keys(args);
  const defs = keys.map((k) => `${id(k)} ${f.types[f.names.indexOf(k)]}`).join(", ");
  const call = `public.${id(name)}(${keys.map((k) => `${id(k)} => (select ${id(k)} from args)`).join(", ")})`;
  const withArgs = keys.length ? `with args as (select * from json_to_record($1::json) as x(${defs})) ` : "";
  return { f, call, withArgs, values: keys.length ? [JSON.stringify(args)] : [] };
}

async function rest(req, url, body, who) {
  const name = url.pathname.slice("/rest/v1/".length), p = url.searchParams;
  const prefer = req.headers.prefer ?? "", single = (req.headers.accept ?? "").includes("pgrst.object");
  let rows, count = null;
  if (name.startsWith("rpc/")) {
    const { f, call, withArgs, values } = await rpc(name.slice(4), body ?? Object.fromEntries(p));
    if (!f.proretset) {
      const r = await db.query(`${withArgs}select ${f.typname === "void" ? `${call}::text` : `to_json(${call})`} as v`, values);
      return f.typname === "void" ? { status: 204 } : { body: r.rows[0].v };
    }
    const where = p.size ? filters(p, "v", { inner: [], embeds: {} }) + order(p, "v") + page(p) : "";
    rows = (await db.query(`${withArgs}select coalesce(json_agg(q.v),'[]') as d from (select to_json(v) as v from ${call} v${where}) q`, values)).rows[0].d;
  } else {
    const t = `public.${id(name)}`, s = selectList(name, "t", p.get("select") ?? "*");
    const back = prefer.includes("return=representation") ? ` select coalesce(json_agg(q),'[]') as d from (select ${s.cols} from m t) q` : " select '[]'::json as d from (select count(*) from m) z";
    if (req.method === "GET" || req.method === "HEAD") {
      const where = filters(p, "t", s);
      if (prefer.includes("count=")) count = (await db.query(`select count(*)::int c from ${t} t${where}`)).rows[0].c;
      rows = (await db.query(`select coalesce(json_agg(q),'[]') as d from (select ${s.cols} from ${t} t${where}${order(p, "t")}${page(p)}) q`)).rows[0].d;
    } else if (req.method === "POST") {
      const list = Array.isArray(body) ? body : [body];
      const keys = [...new Set(list.flatMap(Object.keys))], cols = keys.map(id).join(", ");
      const target = (p.get("on_conflict")?.split(",") ?? pks[name]).map(id).join(", ");
      const set = keys.map((k) => `${id(k)} = excluded.${id(k)}`).join(", ");
      const conflict = prefer.includes("merge-duplicates") ? ` on conflict (${target}) do update set ${set}` : prefer.includes("ignore-duplicates") ? ` on conflict (${target}) do nothing` : "";
      const ret = prefer.includes("return=representation") ? " returning t.*" : "";
      const sql = `insert into ${t} as t (${cols}) select ${cols} from json_populate_recordset(null::${t}, $1::json)${conflict}${ret}`;
      if (ret) rows = (await db.query(`with m as (${sql})${back}`, [JSON.stringify(list)])).rows[0].d;
      else { await db.query(sql, [JSON.stringify(list)]); return { status: 201 }; }
    } else {
      const where = filters(p, "t", s);
      const keys = Object.keys(body ?? {});
      const sql = req.method === "PATCH"
        ? `update ${t} as t set ${keys.map((k) => `${id(k)} = j.${id(k)}`).join(", ")} from json_populate_record(null::${t}, $1::json) j${where}`
        : `delete from ${t} as t${where}`;
      const values = req.method === "PATCH" ? [JSON.stringify(body)] : [];
      if (prefer.includes("return=representation")) rows = (await db.query(`with m as (${sql} returning t.*)${back}`, values)).rows[0].d;
      else { await db.query(sql, values); return { status: 204 }; }
    }
  }
  const headers = { "content-range": `${rows.length ? `0-${rows.length - 1}` : "*"}/${count ?? "*"}` };
  if (single) {
    if (rows.length !== 1) throw Object.assign(new Error("JSON object requested, multiple (or no) rows returned"), { code: "PGRST116", status: 406, detail: `The result contains ${rows.length} rows` });
    return { body: rows[0], headers };
  }
  return { body: rows, headers, status: req.method === "POST" && !name.startsWith("rpc/") ? 201 : 200 };
}

// Auth columns the GoTrue stand-in needs (real Supabase has them all).
await db.exec(`alter table auth.users add column if not exists invited_at timestamptz;
  alter table auth.users add column if not exists last_sign_in_at timestamptz;`);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const iso = (v) => (v ? new Date(v).toISOString() : null);
const user = (u) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
  email_confirmed_at: iso(u.email_confirmed_at), confirmed_at: iso(u.email_confirmed_at), invited_at: iso(u.invited_at),
  last_sign_in_at: iso(u.last_sign_in_at), app_metadata: {}, user_metadata: u.raw_user_meta_data ?? {}, created_at: iso(u.created_at),
});

// Email links, as GoTrue makes them: one live token per user and purpose, replaced by the next one,
// single use, and short-lived. Logged (local only) instead of mailed, so tests can open them.
const LINK_TTL_MS = Number(process.env.DEMO_LINK_TTL_MS ?? 3600_000);
const links = new Map(); // token_hash -> { userId, type, expires }
function issueLink(userId, type, redirectTo) {
  for (const [hash, l] of links) if (l.userId === userId && l.type === type) links.delete(hash);
  const hash = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
  links.set(hash, { userId, type, expires: Date.now() + LINK_TTL_MS });
  return { hash, redirectTo };
}
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, role: "authenticated", email: u.email, exp, aud: "authenticated" })}.demo`, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: "demo-" + u.id, user: user(u) };
}
const find = async (col, v) => (await db.query(`select * from auth.users where ${col}::text = $1`, [v])).rows[0];
const claims = (req) => { try { return JSON.parse(Buffer.from((req.headers.authorization ?? "").split(".")[1], "base64url")); } catch { return null; } };

async function handle(req, url, body) {
  if (url.pathname === "/auth/v1/token") {
    const password = url.searchParams.get("grant_type") === "password";
    let u = password ? await find("email", String(body.email ?? "").toLowerCase()) : await find("id", String(body.refresh_token).replace("demo-", ""));
    // A password sign-in needs a confirmed account, as in Supabase with confirmations on.
    if (u && password && !u.email_confirmed_at) return { status: 400, body: { code: "email_not_confirmed", error_code: "email_not_confirmed", msg: "Email not confirmed" } };
    if (u && password) u = (await db.query("update auth.users set last_sign_in_at = now() where id = $1 returning *", [u.id])).rows[0];
    return u ? { body: session(u) } : { status: 400, body: { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" } };
  }
  if (url.pathname === "/auth/v1/user") { const c = claims(req), u = c && await find("id", c.sub); return u ? { body: user(u) } : { status: 401, body: { msg: "no session" } }; }
  if (url.pathname === "/auth/v1/logout") return { status: 204 };
  // Email links (token_hash), as /auth/confirm uses them: single use, expiring, invite confirms the address.
  if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
    const l = links.get(body.token_hash);
    const expected = { invite: "invite", recovery: "recovery", signup: "signup", email: "signup", magiclink: "magiclink" }[body.type];
    if (!l || l.type !== expected || l.expires < Date.now()) {
      if (l && l.expires < Date.now()) links.delete(body.token_hash);
      return { status: 403, body: { code: "otp_expired", error_code: "otp_expired", msg: "Email link is invalid or has expired" } };
    }
    links.delete(body.token_hash);
    const u = (await db.query("update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), last_sign_in_at = now() where id = $1 returning *", [l.userId])).rows[0];
    if (!u) return { status: 403, body: { code: "otp_expired", error_code: "otp_expired", msg: "Email link is invalid or has expired" } };
    console.log(`VERIFY ok type=${l.type} user=${u.id}`);
    return { body: { ...session(u), user: user(u) } };
  }
  // Password recovery: the same empty 200 for every address, so the reply never says whether an account exists.
  if (url.pathname === "/auth/v1/recover" && req.method === "POST") {
    const u = await find("email", String(body.email ?? "").toLowerCase());
    if (u) {
      const { hash, redirectTo } = issueLink(u.id, "recovery", url.searchParams.get("redirect_to"));
      console.log(`RECOVERY-EMAIL to=${u.email} token_hash=${hash} redirect_to=${redirectTo}`);
    } else console.log("RECOVERY-EMAIL none (unknown address, same reply)");
    return { body: {} };
  }
  // Admin invite, read and delete (service key only). The "email" is only logged, never sent.
  // Invite follows GoTrue's invite.go: a confirmed address is refused (422 email_exists); an existing
  // UNCONFIRMED address gets a new invitation and the SAME user back (invited_at moves, created_at does not).
  const isService = (req.headers.authorization ?? "").endsWith(SERVICE);
  if (url.pathname === "/auth/v1/invite" && req.method === "POST") {
    if (!isService) return { status: 401, body: { msg: "service key required" } };
    const email = String(body.email ?? "").toLowerCase();
    let u = await find("email", email);
    if (u?.email_confirmed_at) return { status: 422, body: { code: "email_exists", error_code: "email_exists", msg: "A user with this email address has already been registered" } };
    u = u
      ? (await db.query("update auth.users set invited_at = now() where id = $1 returning *", [u.id])).rows[0]
      : (await db.query("insert into auth.users(email, raw_user_meta_data, email_confirmed_at, invited_at) values ($1,$2,null,now()) returning *", [email, JSON.stringify(body.data ?? {})])).rows[0];
    const { hash, redirectTo } = issueLink(u.id, "invite", url.searchParams.get("redirect_to"));
    console.log(`INVITE-EMAIL to=${u.email} token_hash=${hash} redirect_to=${redirectTo}`);
    return { body: user(u) };
  }
  const adminUser = url.pathname.match(/^\/auth\/v1\/admin\/users\/([\w-]+)$/);
  if (adminUser && req.method === "GET") {
    if (!isService) return { status: 401, body: { msg: "service key required" } };
    const u = await find("id", adminUser[1]);
    return u ? { body: user(u) } : { status: 404, body: { code: "user_not_found", msg: "User not found" } };
  }
  if (adminUser && req.method === "DELETE") {
    if (!isService) return { status: 401, body: { msg: "service key required" } };
    await db.query("delete from auth.users where id = $1", [adminUser[1]]);
    console.log(`ADMIN-DELETE ${adminUser[1]}`);
    return { body: {} };
  }
  // Tests only: how many Auth users have this address, and whether one is still there.
  if (url.pathname === "/__verify/auth-user" && isService && req.method === "POST") {
    const rows = (await db.query("select id, email_confirmed_at, invited_at, created_at from auth.users where email = $1", [String(body.email).toLowerCase()])).rows;
    return { body: { count: rows.length, users: rows.map(user) } };
  }
  // Tests only: make a pending account the way self sign-up with confirmations on would (unconfirmed, no invite).
  if (url.pathname === "/__verify/unconfirmed-signup" && isService && req.method === "POST") {
    const u = (await db.query("insert into auth.users(email, raw_user_meta_data, email_confirmed_at, created_at) values ($1,$2,null, now() - interval '2 days') returning *",
      [String(body.email).toLowerCase(), JSON.stringify({ display_name: body.name ?? "Pending student" })])).rows[0];
    return { body: user(u) };
  }
  // Tests only: age every live email link of a user, to check expired-link handling.
  if (url.pathname === "/__verify/expire-links" && isService && req.method === "POST") {
    let n = 0;
    for (const l of links.values()) if (l.userId === body.user_id) { l.expires = Date.now() - 1; n++; }
    return { body: { expired: n } };
  }
  // Tests only: move a user's last invitation time back, as if a minute had passed.
  if (url.pathname === "/__verify/age-invite" && isService && req.method === "POST") {
    await db.query("update auth.users set invited_at = invited_at - interval '2 minutes' where id = $1", [body.user_id]);
    return { body: {} };
  }
  // DEMO_CLOCK=1, tests only: move a school's over-limit date 15 days back, as if the grace period had passed.
  if (url.pathname === "/__verify/age-overage" && process.env.DEMO_CLOCK === "1" && isService && req.method === "POST") {
    await db.query("update public.school_plans set over_limit_since = over_limit_since - interval '15 days' where school_id = $1 and over_limit_since is not null", [body.school_id]);
    return { body: {} };
  }
  if (!url.pathname.startsWith("/rest/v1/")) return { status: 404, body: { message: "not supported in demo" } };

  const c = claims(req), service = (req.headers.authorization ?? "").endsWith(SERVICE);
  const role = service ? "service_role" : c ? "authenticated" : "anon";
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true), set_config('request.jwt.claims',$3,true)", [c?.sub ?? "", role, JSON.stringify({ sub: c?.sub, role, email: c?.email })]);
    await db.exec(`set local role ${role}`);
    const r = await rest(req, url, body);
    await db.exec("commit");
    return r;
  } catch (e) {
    await db.exec("rollback");
    console.log(`${req.method} ${decodeURIComponent(url.pathname + url.search).slice(0, 200)} -> ${e.code ?? ""} ${e.message}`);
    return { status: e.status ?? (e.code === "42501" ? 403 : 400), body: { code: e.code ?? "XX000", message: e.message, details: e.detail ?? null, hint: null } };
  }
}

http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (d) => chunks.push(d)).on("end", () => lock(async () => {
    let r; const started = Date.now();
    res.on("finish", () => { const ms = Date.now() - started; if (ms > 1000) console.log(`SLOW ${ms}ms ${req.method} ${decodeURIComponent(req.url).slice(0, 160)}`); });
    try { const raw = Buffer.concat(chunks).toString(); r = await handle(req, new URL(req.url, "http://x"), raw ? JSON.parse(raw) : null); }
    catch (e) { console.log("ERR", e.message); r = { status: 500, body: { message: e.message } }; }
    res.writeHead(r.status ?? 200, { "content-type": "application/json", ...(r.headers ?? {}) });
    res.end(r.body === undefined || req.method === "HEAD" ? undefined : JSON.stringify(r.body));
  }));
}).listen(PORT, "127.0.0.1", () => console.log("demo backend on " + PORT));
