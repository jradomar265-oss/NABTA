# Phase 8 — Owner Decisions

**Status:** V17 is the accepted documentation baseline. **D1–D8 are APPROVED.** **GATE-0 is MET.** GATE-1 and GATE-2 remain **UNAUTHORIZED**.
**Phase 8:** **COMPLETE & CLOSED — 2026-11-30.**
**Phase 7:** **COMPLETE & CLOSED** (2026-11-24).

## Phase 8 closure record — 2026-11-30

- **Environment:** isolated disposable local Supabase project `nabta_phase8_a_20261128`; no Production or existing Staging access.
- **Migrations:** all 001–039 applied in order to the isolated database.
- **RLS and constraints:** verified with populated synthetic transaction and inventory data; wallet, transaction, inventory, classroom-status, teacher-settings and membership isolation passed.
- **Wallet/purchase behavior:** sequential idempotency, duplicate-key handling, concurrent same-key, same-wallet and different-wallet purchases, insufficient-balance failure and non-negative balances passed.
- **Authenticated flows:** student/teacher API and RLS flows passed. Authenticated browser UI was not executed and remains a documented limitation.
- **Fixtures:** temporary catalogue, ledger, event and inventory fixtures were removed. Five synthetic accounts, two classrooms and three memberships remain.
- **Network risk:** the owner explicitly accepted the temporary `0.0.0.0` binding risk for this isolated disposable environment only. It remains network-accessible where firewall rules permit and is not considered secure or internet-proof.
- **Narrow GATE-1 UI extension:** the teacher Classroom Shop Settings UI was authorized and implemented as a narrow local UI extension. Broad GATE-1 remains unauthorized.
- **GATE-2:** remains unauthorized. No production funding, catalogue, purchases or public `submit_challenge` cutover were performed.
- **Phase 9:** may begin under the roadmap.

Closure report: [PHASE8_CLOSURE_REPORT.md](./PHASE8_CLOSURE_REPORT.md).

## How to read this document

- **RECOMMENDED** = the technical recommendation.
- **PENDING** = no explicit owner decision yet.
- **APPROVED** = explicit owner approval recorded with evidence.
- **REJECTED** = explicit owner rejection recorded.
- **DEFERRED** = explicit owner decision to postpone.

No recommendation in this document is an approval.

## Approval status

| ID | Recommendation | Owner approval | Approval date |
|---|---|---|---|
| D1 | Approve V17 | **APPROVED** | — (not supplied) |
| D2 | Approve same-signature wrapper | **APPROVED** | — (not supplied) |
| D3 | Approve submission linkage | **APPROVED** | — (not supplied) |
| D4 | Approve old-core revocation | **APPROVED** | — (not supplied) |
| D5 | Exact UTC activation timestamp | **APPROVED — Path B (deferred)** | — (not supplied) |
| D6 | Permanent exclusions | **APPROVED** | — (not supplied) |
| D7 | Empty catalog for infrastructure | **APPROVED — empty catalogue** | — (not supplied) |
| D8 | Zero-spend implementation | **APPROVED** | — (not supplied) |

## Post-GATE-1 ownership reconciliation — APPROVED

**Owner decision:** `reject_*` trigger helper functions remain owned by `postgres`.
`economy_actor_id()` remains owned by `postgres`.

**Effect:** This supersedes the earlier expectation that these helper functions must be owned by
`nabta_economy_controls`. No ownership migration is required. No database object ownership may be
changed to satisfy the superseded expectation.

**Status:** APPROVED — date not supplied.
**Evidence:** Owner: “reject_* trigger helper functions remain owned by postgres.
economy_actor_id() remains owned by postgres.”

## Owner Approval Recording Procedure

### A. Explicit approval requirements

An approval is valid only when the project owner explicitly states all of the following:

- the decision ID (`D1`–`D8`);
- the exact decision being approved;
- an unambiguous approval statement;
- every required exact value or condition, where applicable.

The following are **not approvals**:

- “as you like”;
- “use your judgment”;
- “looks good”;
- a recommendation in this document;
- a previous assistant message;
- silence, absence of objection, or continued discussion.

An engineering agent must not infer approval from these statements or from the existence of
a recommendation.

### B. Decision statuses

Only these statuses may be recorded:

- `PENDING` — no explicit owner decision.
- `APPROVED` — explicit owner approval recorded.
- `REJECTED` — explicit owner rejection recorded.
- `DEFERRED` — explicit owner decision to postpone.

A status must never change without explicit owner authorization. A recommendation remains
`PENDING` until the owner explicitly approves, rejects or defers it.

### C. Approval record fields

Every approved decision must record:

- **Decision ID**
- **Exact approved wording**
- **Approval date and time**, only if explicitly supplied
- **Required exact values** (for example, D5’s timestamp)
- **Approval evidence** (for example, the exact owner message or signed approval record)
- **Conditions or limitations**

Never invent a date, timestamp, quote, signature or approval evidence. If evidence is not
available, the decision remains `PENDING`.

### D. D5 special handling

D5 is not approved by a general statement, estimated release date, deployment date or
“immediately before release” instruction.

D5 requires:

1. an exact UTC timestamp;
2. ISO 8601 format ending in `Z` (for example `YYYY-MM-DDTHH:MM:SSZ`);
3. the owner’s explicit approval of that exact timestamp.

The engineering agent must not select, estimate or infer the timestamp. Without an exact
approved value, D5 remains `PENDING` and Wallet XP funding cannot activate.

### E. Rejection, deferral and reconsideration

- A `REJECTED` decision remains blocked in its current form. Reconsideration requires the
  owner to state what would need to change or explicitly authorize a revised decision.
- A `DEFERRED` decision remains blocked until the owner explicitly resumes it. Deferral is
  not approval.
- A deferred or rejected decision does not authorize GATE-1 or GATE-2.
- Any replacement decision must be recorded separately; prior recommendations do not carry
  forward automatically.

### F. Authorization gates are independent

- **GATE-0:** all mandatory owner decisions (D1–D8) are explicitly resolved.
- **GATE-1:** separate explicit owner authorization for non-production implementation.
- **GATE-2:** separate explicit owner authorization for production cutover and Wallet XP
  funding activation.

Approving D1–D8 does **not** automatically authorize GATE-1 or GATE-2. GATE-1 does **not**
authorize production deployment or Wallet XP funding. GATE-2 must be recorded separately
after all required tests and approvals.

**Current state: GATE-0 is MET. GATE-1 and GATE-2 are NOT AUTHORIZED.**

## D1. Approve V17 economy contract

- **RECOMMENDED:** Approve V17 as the Phase 8 contract baseline.
- **What it means:** Accept the two-balance, assessment-only, exact-event, cosmetic-shop
  design as the implementation specification.
- **Why recommended:** It is the only reviewed contract that preserves Learning XP,
  excludes competition/reversible awards, closes the old submission path, and defines
  security/RLS/concurrency requirements.
- **Technical consequences:** Contract approval unlocks implementation planning, but does
  not itself authorize migrations or funding. D2–D6/D8 remain mandatory.
- **What could go wrong:** Implementing without approval would create an unreviewed economy;
  treating this recommendation as approval would bypass owner consent.
- **Exact owner decision required:** Approve V17 or reject/revise it.
  - **Approval status:** **APPROVED — date not supplied.**
  - **Approval evidence:** Owner: “I approve D1: V17 is the approved Phase 8 economy
    contract.”
    - **Blocks implementation:** **No — GATE-0 now met; GATE-1 remains separately unauthorized.**

## D2. Same-signature wrapper replacement and Phase 6 interface exception

- **RECOMMENDED:** Approve the same-signature `submit_challenge` wrapper.
- **What it means:** Rename the existing implementation to `submit_challenge_core`, create a
  new `submit_challenge(uuid,jsonb)` wrapper, preserve the application call site and the
  original response.
- **Why recommended:** It preserves Phase 6 grading/validation logic and existing Phase 5
  tests while allowing exact event creation and closing the old direct path.
- **Technical consequences:** The Phase 6 database function object is renamed; its internal
  logic is unchanged. The wrapper is SECURITY DEFINER, owner-controlled, authenticated-only.
- **What could go wrong:** A partial cutover could leave the old path open or break
  submissions. Wrapper errors must remain compatible with existing client behavior.
- **Exact owner decision required:** Approve this Phase 6 interface exception.
    - **Approval status:** **APPROVED — date not supplied.**
    - **Approval evidence:** Owner: “I approve D2.”
    - **Blocks implementation:** **No — GATE-0 now met; GATE-1 remains separately unauthorized.**

## D3. `xp_transactions.assessment_submission_id`

- **RECOMMENDED:** Approve the nullable linkage column and set it in the Phase 6 core.
- **What it means:** Each future assessment XP row stores the exact submission ID that
  produced it; historical rows remain null and excluded.
- **Why recommended:** Matching only student + assessment cannot prove which submission
  produced the XP. The column enables a database-enforced event/XP/submission link.
- **Technical consequences:** One-column Phase 6 write-path change; a composite FK can
  enforce event linkage; historical XP is not backfilled.
- **What could go wrong:** Without it, wallet funding could attach to the wrong submission or
  require an unenforceable application assumption.
- **Exact owner decision required:** Approve the column and core write-path exception.
    - **Approval status:** **APPROVED — date not supplied.**
    - **Approval evidence:** Owner: “I approve D3: add `xp_transactions.assessment_submission_id` and set the exact submission ID in the Phase 6 write path.”
    - **Blocks implementation:** **No — GATE-0 now met; GATE-1 remains separately unauthorized.**

## D4. Old core permission revocation

- **RECOMMENDED:** Revoke execution on `submit_challenge_core` from `PUBLIC`, `anon`,
  `authenticated`, and `service_role`; retain database-owner/test access.
- **What it means:** Students can only enter through the wrapper; the core is internal.
- **Why recommended:** Current ACL grants PUBLIC/anon/authenticated execution. Any
  student-reachable path that skips the wrapper creates assessment XP without an event and
  bypasses Wallet XP policy.
- **Technical consequences:** Requires the wrapper cutover and updated Phase 5 test
  verification. Database owner retains maintenance access.
- **What could go wrong:** Revoking before the wrapper is ready breaks submissions; failing
  to revoke leaves a bypass.
- **Exact owner decision required:** Approve the revocation and its trusted-role exception.
    - **Approval status:** **APPROVED — date not supplied.**
    - **Approval evidence:** Owner: “I approve D4: revoke old-core execute from PUBLIC, anon, authenticated and service_role, retaining database-owner/test access.”
    - **Blocks implementation:** **No — GATE-0 now met; GATE-1 remains separately unauthorized.**

## D5. Wallet activation decision (Path A timestamp / Path B deferred)

- **RECOMMENDED POSITION:** Activate at an exact UTC instant immediately before the first
  production funding release, once the owner supplies it.
- **What it means:** `wallet_funding_started_at` is a fixed timestamptz boundary. Both the
  assessment completion and award timestamps must be at or after it.
- **Why recommended:** It prevents historical XP conversion and excludes late/backfilled
  completions.
- **Technical consequences:** No wallet funding can activate without the exact instant.
  This document does **not** invent or propose a timestamp.
- **What could go wrong:** A wrong or movable boundary changes eligibility; a timestamp
  invented by engineering would violate owner control.
  - **Exact owner decision required:** Choose Path A with an explicit UTC timestamp in ISO
    8601 (`Z`), or Path B explicitly deferring activation/funding.
    - **Approval status:** **APPROVED — Path B, date not supplied.**
    - **Approval evidence:** Owner: “I approve D5-B: funding is deferred. I authorize schema-only local/staging GATE-1 without an activation timestamp, subject to separate GATE-1 authorization.”
    - **Owner decision:** Path B selected. No timestamp supplied. D5-A not selected.
    - **D5-B scope:** schema-only local/staging work is permitted, subject to a separate GATE-1 authorization. Production activation and Wallet XP funding remain disabled.
    - **Blocks implementation:** **No for D5; GATE-1 remains separately unauthorized.**

## D6. Permanent MVP award exclusions

- **RECOMMENDED:** Permanently exclude historical, late, backfilled, ambiguous, and
  competition awards from Wallet XP in the MVP.
- **What it means:** Only exact future assessment events with verified linkage can fund
  Wallet XP.
- **Why recommended:** It avoids retroactive conversion, protects Phase 7 reversals and keeps
  funding auditable.
- **Technical consequences:** No event/backfill is created for excluded rows; those rows
  remain Learning XP only.
- **What could go wrong:** A silent backfill or inferred award would create unfair balances
  and break reconciliation.
- **Exact owner decision required:** Confirm the permanent MVP exclusion.
    - **Approval status:** **APPROVED — date not supplied.**
    - **Approval evidence:** Owner: “I approve D6: permanently exclude historical, late, backfilled, ambiguous and competition awards from Wallet XP.”
    - **Blocks implementation:** **No — GATE-0 now met; GATE-1 remains separately unauthorized.**

## D7. Initial cosmetic catalog and prices

- **RECOMMENDED:** Defer catalog launch; permit infrastructure preparation with an **empty
  catalog**.
- **What it means:** No cosmetic items are available; no purchases can occur until a
  separately approved catalog and prices are added.
- **Why recommended:** It allows schema, RLS, RPC, idempotency and reconciliation work
  without inventing products or prices.
- **Technical consequences:** Shop UI may show an empty state; purchase acceptance cannot be
  claimed until catalog approval.
- **What could go wrong:** Shipping placeholder items/prices would be an unauthorized
  product decision; testing purchases requires disposable catalog fixtures, not production
  items.
- **Exact owner decision required:** Approve the empty-catalog deferral, with later catalog
  and prices approved separately.
    - **Approval status:** **APPROVED — empty catalogue, date not supplied.**
    - **Approval evidence:** Owner: “I approve D7: the initial catalogue is empty; no items or prices are approved until a separate catalogue decision.”
    - **Blocks implementation:** **No — GATE-0 now met; GATE-1 remains separately unauthorized.**

## D8. Zero-spend implementation commitment

- **RECOMMENDED:** Confirm **$0 new spending** for Phase 8.
- **What it means:** No paid services, subscriptions, paid APIs, or new infrastructure.
- **Why recommended:** The project must not incur unapproved recurring cost.
- **Technical consequences:** Any paid dependency requires separate explicit owner approval
  before use.
- **What could go wrong:** A trial/plan or paid API could create an unapproved charge.
- **Exact owner decision required:** Confirm the zero-spend policy.
    - **Approval status:** **APPROVED — date not supplied.**
    - **Approval evidence:** Owner: “I confirm D8: Phase 8 implementation has $0 new spending.”
    - **Blocks implementation:** **No. All D1–D8 decisions are resolved; GATE-1 remains separately required.**

## Decision gate

Implementation may begin only after D1–D6 and D8 are explicitly approved. D7 must be
explicitly approved as an empty-catalog deferral or replaced by an approved catalog decision.

**All decisions remain PENDING. No approval is recorded by this document.**
