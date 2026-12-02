# NABTA — Staging Rehearsal Plan

**Review-only.** No staging project has been verified or modified.

## 1. Staging identity and availability

Current status: **UNKNOWN**.

No separate Staging project reference has been provided or verified. No database connection was made.

Before any rehearsal:

1. Create or identify a dedicated Staging Supabase project.
2. Record its project reference and prove it is **not** `syihlkyrppoxzajjuplu`.
3. Use a scoped read-only connection for inspection.
4. Do not use Production as Staging.
5. Do not copy credentials into repository files.

If no Staging project exists, one must be created and separately approved before rehearsal.

## 2. Required environment parity

- Same PostgreSQL major version as Production.
- `pgcrypto`, `supabase_vault`, `uuid-ossp`.
- `extensions.hmac`.
- `auth.uid()` and hosted-role behavior.
- Vault schema and test signing secret (never a Production secret).
- Matching application env configuration for Staging only.

## 3. Rehearsal sequence

1. Snapshot/backup Staging.
2. Record current object inventory and migration history.
3. Run `PRECHECKS.candidate.sql` read-only.
4. Confirm exact baseline:
   - 001–015 full, or a known earlier state.
   - If baseline differs, use the appropriate fresh/ALL bundle on an empty clone, not PENDING.
5. Apply missing migrations in filename order using the phase gates in `DEPLOYMENT_EXECUTION_ORDER.md`.
6. Re-run PRECHECKS after each phase.
7. Validate:
   - function signatures and owners;
   - `SECURITY DEFINER` and fixed `search_path`;
   - RLS policies, grants and roles;
   - no unexpected data;
   - Vault metadata;
   - PostgREST schema visibility.
8. Test application flows with non-production test accounts:
   - student dashboard/shop;
   - teacher classroom settings;
   - no purchases or funding;
   - no public submission cutover.
9. Record results and failures.
10. Restore snapshot if rehearsal fails.

## 4. Expected outcomes

- No migration errors.
- All 39 migrations represented exactly once in order.
- Recommendation chain ends at 028; no one-argument RPC remains.
- `intervention_evaluations` exists for 021/023/027.
- Economy chain 033–039 complete; no activation config row.
- No catalogue items or prices.
- No wallet credits or purchases.
- No public `submit_challenge` cutover.
- PRECHECKS definition-level checks pass.

## 5. Rollback

- Prefer snapshot restore.
- Do not manually drop individual migrations without a reviewed recovery plan.
- Preserve logs and inventory evidence.
- Do not rollback Production during this task.

## 6. Prohibited in rehearsal

- Production access.
- Production credentials.
- Vault/secret creation or rotation without separate approval.
- Paid APIs.
- Live AI providers.
- Wallet funding, purchases or catalogue inserts.
- Public submission cutover.
- Git commits or pushes.

## 7. Readiness

Staging rehearsal is **not ready to begin** until a verified Staging project exists, a read-only baseline is recorded, and the owner approves the rehearsal window.
