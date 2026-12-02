# Phase 8 — Implementation Plan

**Status:** Planning only. Phase 8 **NOT STARTED — NOT AUTHORIZED**.
**Contract:** Revision 9 — **FINAL PROPOSED — NOT APPROVED**.
**Phase 7:** Complete and closed; must remain unchanged.

This plan assumes D1–D8 are explicitly approved. No approval is inferred from this
document, previous recommendations, or “use your judgment.”

## 1. Preconditions

- D1 Revision 9 approved.
- D2 Phase 6 wrapper exception approved.
- D3 `assessment_submission_id` approved.
- D4 old-core revocation approved.
- D5 exact activation timestamp/timezone supplied.
- D6 permanent exclusions confirmed.
- D7 catalog/prices approved or explicitly deferred with an empty catalog.
- D8 zero-spend confirmed.

No work package below may run before its dependencies are approved.

## 2. Authorization gates

### GATE-0 — Documentation and decision readiness

Required before any implementation:

- D1–D8 explicitly approved in `PHASE8_OWNER_DECISIONS.md`;
- exact D5 UTC timestamp supplied;
- no unresolved blocker in this plan;
- Phase 7 remains closed and unchanged.

**Current status: NOT MET. All D1–D8 are PENDING.**

### GATE-1 — Non-production implementation authorization

Authorizes implementation and testing in **local/staging only**:

- tables, columns, constraints, indexes, RLS and grants;
- wallet provisioning rows/triggers;
- catalog/status views;
- wrapper/core, event triggers and purchase RPCs in the non-production environment;
- automated and manual tests.

It does **not** authorize:
- production deployment or production ACL cutover;
- production Wallet XP funding;
- production shop activation.

GATE-1 required:
- GATE-0;
- approved Phase 6 interface exceptions;
- approved old-core revocation;
- approved empty catalog or catalog;
- zero-spend confirmation.

### GATE-2 — Production cutover and funding activation

Separate, later approval for production deployment and funding. GATE-1 does not grant it.

Required:

- GATE-1 complete;
- D5 timestamp exact and approved;
- all integrity/concurrency/RLS/reconciliation tests passed;
- Phase 5/6/7 regression passed;
- no unresolved reconciliation mismatch;
- explicit owner approval of production cutover and activation.

This gate authorizes the production wrapper/core cutover, event validation/funding triggers
and active purchase path. Wallet funding must not activate merely because non-production
infrastructure is ready or because the timestamp has arrived.

## 3. Deployment strategy

Two-phase deployment avoids a partially deployed wrapper/permission state.

### Phase A — non-production schema and implementation

- Add tables, columns, constraints, indexes, RLS and grants.
- Add wallet rows for existing profiles and the profile wallet-provisioning trigger.
- Add the `assessment_submission_id` column.
- Implement wrapper/core, event triggers and purchase RPCs **in local/staging only**.
- Do **not** deploy this to production or activate Wallet XP funding.
- Existing production `submit_challenge` and Phase 5/7 behavior remain unchanged.

### Phase B — single transactional cutover after GATE-2

In one database transaction:

- set the approved activation row;
- create event validation/funding triggers;
- update the core to set `assessment_submission_id`;
- rename core, revoke all client execute;
- create the same-signature wrapper and grant authenticated;
- create/enable purchase and settings RPCs;
- commit, then reload PostgREST schema cache.

No part of Phase B is infrastructure-only; it is the production funding activation and
requires GATE-2.

DDL and privilege changes are transactional. The wrapper does not become visible while the
old authenticated path remains open.

### Rollback

- **Before cutover:** drop additive objects and restore the old core ACL; no wallet data
  exists.
- **Cutover transaction failure:** PostgreSQL rolls back all DDL/privileges; verify old
  function remains authoritative.
- **After real submissions/purchases:** no naive destructive rollback. Disable new
  purchases/funding through an approved compensating migration, preserve all ledgers, and
  reconcile before any reverse migration.

### Dependency-aware sequence

1. **Authorization verification** — GATE-0; no implementation before D1–D8.
2. **Schema foundation** — tables, columns, constraints, RLS/grants; no funding.
3. **Secure wrapper/core cutover** — rename/revoke/create wrapper; Phase 5 parity.
4. **Assessment event/linkage** — exact submission/XP link, event validation.
5. **Wallet provisioning** — backfill/future rows, config guard.
6. **Funding rules/exclusions** — eligible-only credits, no historical/competition.
7. **Student shop visibility** — enabled-classroom catalog/status views.
8. **Atomic purchases** — RPC, idempotency, profile/settings/wallet locks.
9. **Teacher shop controls** — ownership RPC and default-off setting.
10. **RLS/grants/concurrency** — direct-DML denial, ACL, lock tests.
11. **Reconciliation/integrity** — wallet/event/XP/Learning reconciliation.
12. **Phase 5/6/7 regression** — no behavior regression.
13. **Staged production activation** — GATE-2; explicit funding approval only after all
    prior gates and tests pass.

Dependencies are cumulative. Steps 1–9 are implemented and tested in local/staging under
GATE-1; steps 11–12 verify; GATE-2 is required for production steps; step 13 is the
production activation. A later step cannot justify an earlier gate being skipped.

## 4. Work packages

### WP0 — Approval gate

- **Objective:** Record decisions D1–D8 and verify GATE-0.
- **Files/objects:** none.
- **Dependencies:** owner.
- **Security:** no implementation.
- **Tests:** decision record review.
- **Stop:** any required approval missing; D5 timestamp absent.

### WP1 — Schema foundation

- **Objective:** Add `economy_config`, `student_wallets`, `wallet_transactions`,
  `assessment_award_events`, `shop_items`, `shop_purchases`, `student_inventory`,
  `classroom_shop_settings`, and `xp_transactions.assessment_submission_id`.
- **Files/objects:** new migration; schema/constraints/FKs/indexes.
- **Dependencies:** D3, D4, D5 planning.
- **Security:** constraints, no client write grants, RLS enabled, internal helper ownership.
- **Migration/rollback:** additive migration; down migration can drop empty objects. No live
  wallet path yet.
- **Tests:** object existence, FKs, CHECKs, uniqueness, no direct DML for anon/auth.
- **Stop:** any table/column conflicts with Phase 5/7 schema.

### WP2 — Wallet provisioning and configuration

- **Objective:** Backfill zero wallets and provision future profiles; add singleton
  activation guard.
- **Files/objects:** migration functions/triggers; `economy_config`.
- **Dependencies:** WP1; D5 timestamp.
- **Security:** SECURITY DEFINER owner migration owner, fixed `search_path`, no client
  execute.
- **Migration/rollback:** backfill `ON CONFLICT DO NOTHING`; guard prevents UPDATE/DELETE.
- **Tests:** existing profiles one row; new profile one row; duplicate backfill safe;
  config singleton/immutability; authenticated/service updates denied.
- **Stop:** no exact activation timestamp approved; no wallet rows for fixtures.

### WP3 — Exact XP linkage and wrapper cutover

- **Objective:** Populate `assessment_submission_id`; rename core; create wrapper; close old
  ACL.
- **Files/objects:** Phase 6 core write path, wrapper, grants, PostgREST cache.
- **Dependencies:** WP1, WP2, GATE-1, D2/D3/D4.
- **Security:** wrapper SECURITY DEFINER owner, `search_path=''`; auth null check; no student
  parameter; core owner-only.
- **Migration/rollback:** one transaction; capture old function/ACL before cutover; verify
  wrapper exists before revoking old path.
- **Tests:** exact submission→XP; wrapper response/error parity; old core denial for PUBLIC,
  anon, authenticated, service; Phase 5 suites.
- **Stop:** old path remains reachable; wrapper/error parity fails; Phase 5 regression fails.

### WP4 — Event validation and wallet funding

- **Objective:** Validate every event, fund only `eligible`, no funding for
  `excluded_review`.
- **Files/objects:** event validation trigger, funding trigger, wallet ledger, wallet
  balance.
- **Dependencies:** WP3, GATE-1 (non-production).
- **Security:** SKIP locked internal functions; fixed `search_path`; no client execute.
- **Migration/rollback:** create triggers in cutover; rollback drops triggers before any
  live event.
- **Tests:** eligible credit; excluded no credit; duplicate rejected; exact link/amount;
  retake no event; late/backfill excluded; atomic rollback; concurrent submissions.
- **Stop:** any wallet balance change without ledger/event/XP link.

### WP5 — Classroom shop controls and catalog views

- **Objective:** Teacher toggle RPC; student status/catalog views; multi-classroom rule.
- **Files/objects:** `classroom_shop_settings`, `classroom_shop_status`,
  `student_shop_items`, `set_classroom_shop_enabled`.
- **Dependencies:** WP1; D7.
- **Security:** no direct settings/shop item table grants; security-definer views filtered
  by membership; teacher RPC validates ownership; no anon.
- **Migration/rollback:** additive; empty catalog safe.
- **Tests:** enabled/disabled, multiple memberships, cross-class isolation, unauthorized,
  updated_by, teacher own-class only.
- **Stop:** disabled shop exposes item data or cross-class status.

### WP6 — Purchase transaction

- **Objective:** Atomic idempotent purchase with profile→settings→wallet lock order.
- **Files/objects:** `purchase_shop_item`, purchase/inventory/debit writes.
- **Dependencies:** WP2, WP5, GATE-1 (non-production).
- **Security:** SECURITY DEFINER owner, fixed `search_path`; auth null check; no client price
  or balance; direct DML denied.
- **Migration/rollback:** create RPC in cutover; disable purchases by shop settings if
  needed; preserve purchase/ledger history.
- **Tests:** new purchase; insufficient; inactive/disabled/owned; idempotent retry after
  deactivation/price/disablement; different item key conflict; concurrent same-key;
  purchase/submission and purchase/purchase lock tests; no negative wallet/inventory.
- **Stop:** any duplicate debit/inventory or deadlock.

### WP7 — Minimal student/teacher UI

- **Objective:** Read views, display balance/catalog/owned, explicit confirmation, teacher
  toggle.
- **Files/objects:** application UI/actions (not in this planning task).
- **Dependencies:** WP5/WP6; D7.
- **Security:** no client wallet mutation; server RPC only.
- **Migration/rollback:** UI can be hidden behind existing route; no data migration.
- **Tests:** accessibility, disabled state, retry, no Learning XP change.
- **Stop:** empty catalog deferred or RPC unavailable.

### WP8 — Verification and closure

- **Objective:** Full regression, security, concurrency, reconciliation and evidence.
- **Dependencies:** all prior.
- **Security:** no exception to ACL/RLS.
- **Tests:** Phase 5/6, Phase 7, competition suites, wallet/event RLS, lock/concurrency,
  source/direction, reconciliation, `class_top10()`.
- **Stop:** any unresolved reconciliation mismatch.

### WP9 — Production funding activation

- **Objective:** Activate Wallet XP funding only after GATE-2.
- **Dependencies:** WP8 complete; D5 timestamp approved; explicit production activation
  approval.
- **Security:** verify config timestamp, ACLs, triggers and RLS one final time.
- **Migration/rollback:** activation is a separate controlled step; if activation fails,
  disable funding without deleting ledgers and preserve events.
- **Tests:** post-activation smoke, first eligible event, excluded event, reconciliation,
  no historical credit.
- **Stop:** any missing gate, wrong timestamp, or mismatch.

## 5. Required test matrix

### Existing regressions

- Phase 5 lifecycle and per-student tests.
- Phase 6 recommendation/revision tests.
- Phase 7 competition/XP settlement and reversal.
- `verify_016`, `verify_017`, `verify_018`; `check:competitions`; `check:ai`.
- Typecheck, lint, build.

### New tests

- wallet provisioning and backfill;
- config singleton/immutability;
- wrapper auth/null/error parity;
- old core ACL denial;
- exact submission/XP/event linkage;
- eligible vs excluded funding;
- duplicate event/credit/debit;
- atomic rollback;
- concurrent submissions;
- catalog visibility, multi-class, disabled/unauthorized;
- teacher toggle authorization;
- purchase idempotency/retries/concurrency;
- source/direction CHECKs;
- no negative wallet/inventory;
- Phase 7 independence;
- wallet + Learning XP reconciliation;
- `class_top10()` remains assessment-only;
- no funding before GATE-2; no historical credit after activation;
- production activation rollback/disable preserves ledger and event history.

## 6. Files/objects expected

New migration objects:

- `economy_config`
- `student_wallets`
- `wallet_transactions`
- `assessment_award_events`
- `shop_items`
- `shop_purchases`
- `student_inventory`
- `classroom_shop_settings`
- `classroom_shop_status` view
- `student_shop_items` view

Modified Phase 6 object:

- `submit_challenge` → `submit_challenge_core` plus wrapper.
- `xp_transactions.assessment_submission_id`.

No Phase 7 or grading logic changes.

## 7. Stop conditions

Stop immediately if:

- any required owner decision is missing;
- the activation timestamp is not fixed;
- old `submit_challenge` remains executable by students;
- exact submission/XP linkage cannot be enforced;
- a migration would leave a wrapper/permission partial state;
- any Phase 5 or Phase 7 regression fails;
- wallet/event reconciliation is nonzero;
- a purchase can duplicate debit/inventory or create a negative balance;
- a disabled shop can still expose catalog data or permit purchase;
- implementation would require paid services or unapproved dependencies;
- GATE-2 lacks explicit production activation approval;
- wallet funding activates automatically because a timestamp passed.

**This plan does not authorize implementation. Phase 8 remains NOT STARTED.**
