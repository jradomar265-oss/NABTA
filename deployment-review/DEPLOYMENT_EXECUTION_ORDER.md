# NABTA — Deployment Execution Order

**Review-only.** Do not execute without explicit owner approval and a verified, separate Staging project.

## 1. Global rule

Apply migrations in filename order. Do not apply a later migration to compensate for an unverified earlier migration.

```text
001 → 002 → 003 → 004 → 005 → 006 → 007 → 008 → 009 → 010
→ 011 → 012 → 013 → 014 → 015 → 016 → 017 → 018 → 019 → 020
→ 021 → 022 → 023 → 024 → 025 → 026 → 027 → 028
→ 029 → 030 → 031 → 032 → 033 → 034 → 035 → 036 → 037 → 038 → 039
```

## 2. Phase gates

### Phase 1 — 001–015: core learning

Before proceeding:

- Verify all core tables, columns, functions, policies and grants.
- Verify `is_classroom_member` and `submit_challenge`.
- Confirm no partial core migration.

### Phase 2 — 016–020: competitions, context, provenance

Before proceeding:

- Verify competitions tables/functions/RLS.
- Verify lesson-context tables, guards and provenance receipts.
- Verify the lesson-context Vault secret or confirm provenance is not being activated.
- Do not apply 020 without its Vault prerequisite if provenance generation is to be used.

### Phase 3 — 021–028: interventions and recommendations

Strict sub-order:

```text
021 → 022 → 023
024 → 025 → 026 → 027 → 028
```

Rules:

- 021 must be complete before 023 or 027.
- 024 must never remain the final recommendation state.
- 025/026/028 must follow 024.
- Provision the Vault signing secret before enabling refresh.
- Do not expose the intermediate 024 RPC to the application.

### Phase 4 — 029–032: XP and chapters

- 030 depends on 029.
- 032 depends on 031.
- Verify XP ledger constraints and chapter policies before proceeding.

### Phase 5 — 033–039: economy

Strict order:

```text
033 → 034 → 035 → 036 → 037 → 038 → 039
```

Rules:

- Do not apply 034–039 without 033.
- Do not cut over public `submit_challenge`; 038 is staged only.
- Do not insert an activation row or catalogue items.
- Do not enable Wallet XP funding.
- Verify hosted role/ownership behavior before 033.

## 3. Mandatory stop conditions

Stop before any migration if:

- Production or Staging identity is not verified.
- The target is not a dedicated non-Production project.
- PRECHECKS shows an unexpected or partial object.
- Migration files 001–039 are not the byte-verified candidates.
- The Vault secret is missing when the phase requires it.
- A role/ownership assumption fails.
- A backup/snapshot is unavailable.
- The owner has not approved the exact execution window.

## 4. Post-apply verification

After each phase:

- Re-run PRECHECKS.
- Verify schemas, functions, owners, `SECURITY DEFINER`, `search_path`, grants, policies and triggers.
- Confirm no data was inserted by migrations.
- Confirm public `submit_challenge` is unchanged unless separately approved.
- Confirm no economy activation, funding, catalogue or purchases occurred.
- Reload PostgREST schema cache only after successful schema verification and separate approval.

## 5. Rollback

- Use a pre-application snapshot/restore; migrations are not broadly idempotent and have no complete down path.
- Do not attempt ad hoc drops of partially applied objects without a reviewed recovery plan.
- Preserve audit evidence before any rollback.
