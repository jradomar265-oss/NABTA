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

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const user = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, role: "authenticated", email: u.email, exp, aud: "authenticated" })}.demo`, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: "demo-" + u.id, user: user(u) };
}
const find = async (col, v) => (await db.query(`select id, email from auth.users where ${col}::text = $1`, [v])).rows[0];
const claims = (req) => { try { return JSON.parse(Buffer.from((req.headers.authorization ?? "").split(".")[1], "base64url")); } catch { return null; } };

async function handle(req, url, body) {
  if (url.pathname === "/auth/v1/token") {
    const u = url.searchParams.get("grant_type") === "password" ? await find("email", body.email) : await find("id", String(body.refresh_token).replace("demo-", ""));
    return u ? { body: session(u) } : { status: 400, body: { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" } };
  }
  if (url.pathname === "/auth/v1/user") { const c = claims(req), u = c && await find("id", c.sub); return u ? { body: user(u) } : { status: 401, body: { msg: "no session" } }; }
  if (url.pathname === "/auth/v1/logout") return { status: 204 };
  // Admin invite and delete (service key only). The "email" is only logged, never sent.
  const isService = (req.headers.authorization ?? "").endsWith(SERVICE);
  if (url.pathname === "/auth/v1/invite" && req.method === "POST") {
    if (!isService) return { status: 401, body: { msg: "service key required" } };
    if (await find("email", body.email)) return { status: 422, body: { code: "email_exists", error_code: "email_exists", msg: "A user with this email address has already been registered" } };
    const u = (await db.query("insert into auth.users(email, raw_user_meta_data) values ($1,$2) returning id, email", [body.email, JSON.stringify(body.data ?? {})])).rows[0];
    console.log(`INVITE-EMAIL to=${u.email} redirect_to=${url.searchParams.get("redirect_to")}`);
    return { body: user(u) };
  }
  const adminUser = url.pathname.match(/^\/auth\/v1\/admin\/users\/([\w-]+)$/);
  if (adminUser && req.method === "DELETE") {
    if (!isService) return { status: 401, body: { msg: "service key required" } };
    await db.query("delete from auth.users where id = $1", [adminUser[1]]);
    console.log(`ADMIN-DELETE ${adminUser[1]}`);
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
