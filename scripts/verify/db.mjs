// In-memory Postgres with a minimal Supabase-shaped bootstrap. No real database is touched.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "./vendor/pglite/package/dist/index.js";
import { pgcrypto } from "./vendor/pglite/package/dist/contrib/pgcrypto.js";

export const REPO = fileURLToPath(new URL("../../", import.meta.url)).replace(/[\\/]$/, "");

const BOOTSTRAP = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator noinherit login;
grant anon, authenticated, service_role to authenticator;
create schema extensions; grant usage on schema extensions to public;
create extension pgcrypto with schema extensions;
create schema auth; grant usage on schema auth to public;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz default now(),
  raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select jsonb_build_object('sub', auth.uid(), 'role', auth.role()) $$;
create schema storage; grant usage on schema storage to public;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create schema vault;
create table vault.decrypted_secrets (id uuid default gen_random_uuid(), name text, decrypted_secret text);
create schema supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key, name text);
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export async function freshDb({ upTo = "99999999999999" } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(BOOTSTRAP);
  const dir = join(REPO, "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const version = file.split("_")[0];
    if (version > upTo) break;
    try {
      await db.exec(readFileSync(join(dir, file), "utf8").replace(/^\uFEFF/, ""));
      await db.query("insert into supabase_migrations.schema_migrations(version, name) values ($1,$2) on conflict do nothing", [version, file]);
    } catch (e) {
      throw new Error(`${file}: ${e.message}${e.where ? "\n" + e.where : ""}`);
    }
  }
  return db;
}

export async function rollback(db, file) {
  await db.exec(readFileSync(join(REPO, "supabase", "rollback", file), "utf8").replace(/^\uFEFF/, ""));
}

// Run one statement as an authenticated user (or service_role), like PostgREST does.
// commit=false rolls back so checks do not affect each other.
export async function as(db, uid, sql, params = [], { role = "authenticated", commit = false } = {}) {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true), set_config('request.jwt.claims',$3,true)", [uid ?? "", role, JSON.stringify({ sub: uid, role })]);
    await db.exec(`set local role ${role}`);
    const r = await db.query(sql, params);
    await db.exec(commit ? "commit" : "rollback");
    return { rows: r.rows, count: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec("rollback");
    return { error: e.message };
  }
}
