// Loads pitch/judge-link/5-demo-data.sql into the local demo database (DEMO_JUDGE=1 in fakebase.mjs).
// The demo database already has every migration, so this adds only what file 5 expects from a Supabase project.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO } from "./db.mjs";

export const JUDGE6_ID = "d0000000-0000-4000-8000-000000000061";

export async function seedJudgeDemo(db) {
  await db.exec(`
    alter table auth.users add column if not exists instance_id uuid, add column if not exists aud text, add column if not exists role text,
      add column if not exists encrypted_password text, add column if not exists confirmation_token text, add column if not exists recovery_token text,
      add column if not exists email_change_token_new text, add column if not exists email_change text, add column if not exists updated_at timestamptz;
    create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), provider_id text, user_id uuid, identity_data jsonb,
      provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
    create schema if not exists nabta_setup;
    create table if not exists nabta_setup.done (part integer primary key);
    insert into nabta_setup.done values (1), (2), (3), (4) on conflict do nothing;`);
  let sql = readFileSync(join(REPO, "pitch", "judge-link", "5-demo-data.sql"), "utf8").replace(/^﻿/, "");
  // A local-only password, and a fixed id for judge6.
  sql = sql.replace("'CHOOSE-A-PASSWORD'", "'local-rehearsal-only'");
  sql = sql.replace("declare v uuid := gen_random_uuid();", `declare v uuid := case p_email when 'judge6@nabta.test' then '${JUDGE6_ID}'::uuid else gen_random_uuid() end;`);
  // The demo already has its own Vault keys, which the local app is configured with: keep those.
  sql = sql.slice(0, sql.indexOf("-- Two keys that the database")) + "insert into nabta_setup.done values (5);\ncommit;\n";
  await db.exec(sql);
}
