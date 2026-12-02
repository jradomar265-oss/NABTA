# NABTA — Phase 8 Owner Decision Sheet

**Accepted documentation baseline:** `docs/phase8/ECONOMY_CONTRACT_V17.md`
**D1:** APPROVED — date not supplied
**D2:** APPROVED — date not supplied
**D3:** APPROVED — date not supplied
**D4:** APPROVED — date not supplied
**D5:** APPROVED — Path B (funding deferred)
**D6:** APPROVED — date not supplied
**D7:** APPROVED — empty catalogue
**D8:** APPROVED — date not supplied
**Ownership reconciliation:** APPROVED — `reject_*` and `economy_actor_id()` remain `postgres`-owned
**GATE-0:** MET
**GATE-1:** UNAUTHORIZED
**GATE-2:** UNAUTHORIZED

This sheet records decisions. D1–D8 are approved and GATE-0 is met. No implementation,
funding or gate is authorized.

## Decision flow

1. **V17 accepted as documentation baseline** — completed. This is not D1 approval.
2. **D1–D8 owner decisions** — all APPROVED. GATE-0 met.
3. **GATE-0** — met after D1–D8 were resolved.
4. **GATE-1** — requires separate explicit owner authorization for local/staging implementation.
5. **GATE-2** — separate later authorization for production cutover and Wallet XP funding.

## D1 — Approve V17 as the Phase 8 economy contract

**Status:** **APPROVED — date not supplied.**

**Exact decision:** Ratify V17 as the Phase 8 economy contract.

**Approving means:** V17 becomes the authoritative economy design. It does not authorize GATE-1,
migrations, production deployment or funding.

**Rejecting/deferring:** Phase 8 remains blocked.

**Approval wording:**

> I approve D1: V17 is the approved Phase 8 economy contract.

## D2 — Approve the submission wrapper

**Status:** **APPROVED — date not supplied.** Owner evidence: “I approve D2.”

**Exact decision:** Approve renaming the existing function to `submit_challenge_core` and creating
a same-signature public `submit_challenge` wrapper.

**Approving means:** Existing submission behavior is preserved while exact assessment events can be
recorded; the core becomes owner-only.

**Rejecting/deferring:** No exact event path; Wallet XP funding cannot be implemented.

**Approval wording:**

> I approve D2: the same-signature `submit_challenge` wrapper and Phase 6 interface exception.

## D3 — Approve assessment submission linkage

**Status:** **APPROVED — date not supplied.** Owner evidence: “I approve D3: add `xp_transactions.assessment_submission_id` and set the exact submission ID in the Phase 6 write path.”

**Exact decision:** Approve adding `xp_transactions.assessment_submission_id` and setting it in the
Phase 6 write path.

**Approving means:** Future assessment XP identifies the exact submission. Historical rows remain
null and excluded.

**Rejecting/deferring:** Exact event-to-XP linkage cannot be enforced.

**Approval wording:**

> I approve D3: add `assessment_submission_id` and set the exact submission ID in the Phase 6
> write path.

## D4 — Approve old-core revocation

**Status:** **APPROVED — date not supplied.** Owner evidence: “I approve D4: revoke old-core execute from PUBLIC, anon, authenticated and service_role, retaining database-owner/test access.”

**Exact decision:** Revoke execution on the old core from `PUBLIC`, `anon`, `authenticated` and
`service_role`, while retaining database-owner/test access.

**Approving means:** Students can only enter through the wrapper; the bypass closes.

**Rejecting/deferring:** A bypass remains open and event integrity cannot be guaranteed.

**Approval wording:**

> I approve D4: revoke old-core execute from client roles and service_role, retaining
> database-owner/test access.

## D5-A — Funding intended

**Status:** **NOT SELECTED.**

**Exact decision:** Approve an exact UTC timestamp as the intended Wallet XP funding eligibility
boundary.

**Required format:** `YYYY-MM-DDTHH:MM:SSZ`

**What approval means:**

- The timestamp is the intended funding eligibility boundary.
- Approval of D5 alone does **not** activate funding.
- The timestamp must not be inserted into production `economy_config` or any production
  activation configuration before GATE-2 authorization.
- Wallet XP funding remains disabled until GATE-2 is separately authorized and the approved
  production cutover procedure is followed.
- Local/staging testing must not activate production funding.

**Approval wording:**

> I approve D5 Path A with the exact UTC timestamp:
> `YYYY-MM-DDTHH:MM:SSZ`.
>
> This approves the intended funding eligibility boundary only. It does not activate funding.
> The timestamp must not be inserted into production activation configuration before GATE-2.
> Wallet XP funding remains disabled until GATE-2 is separately authorized and the production
> cutover procedure is followed. Local/staging testing must not activate production funding.

## D5-B — Funding deferred

**Status:** **APPROVED — date not supplied.** Owner evidence: “I approve D5-B: funding is deferred. I authorize schema-only local/staging GATE-1 without an activation timestamp, subject to separate GATE-1 authorization.”

**Exact decision:** Defer activation and Wallet XP funding.

**What approval means:**

- No activation timestamp is inserted.
- Production activation and Wallet XP funding remain disabled.
- Deferral alone does **not** authorize GATE-1.
- The owner has separately authorized schema-only local/staging work without a timestamp,
  subject to separate GATE-1 authorization.
- Production insertion and funding remain blocked until D5-A is later resolved and GATE-2 is
  separately authorized.

**Approval wording:**

> I approve D5-B: funding is deferred. I authorize schema-only local/staging GATE-1 without an
> activation timestamp, subject to separate GATE-1 authorization.

## D5 documentation status

**D5 is resolved: Path B selected.** Funding is deferred; no timestamp was supplied. Schema-only
local/staging work is permitted without a timestamp, **subject to separate GATE-1 authorization**.
D5-A is not selected. Production activation and Wallet XP funding remain disabled.

## D6 — Permanent MVP exclusions

**Status:** **APPROVED — date not supplied.** Owner evidence: “I approve D6: permanently exclude historical, late, backfilled, ambiguous and competition awards from Wallet XP.”

**Exact decision:** Permanently exclude historical, late, backfilled, ambiguous and competition
awards from Wallet XP.

**Approving means:** Only exact future assessment events can fund Wallet XP.

**Rejecting/deferring:** Funding fairness and auditability remain unresolved.

**Approval wording:**

> I approve D6: permanently exclude historical, late, backfilled, ambiguous and competition
> awards from Wallet XP.

## D7 — Catalogue

**Status:** **APPROVED — empty catalogue; date not supplied.** Owner evidence: “I approve D7: the initial catalogue is empty; no items or prices are approved until a separate catalogue decision.”

**Exact decision:** Keep the initial catalogue empty unless the owner supplies and approves
specific items and prices.

**Approving empty catalogue means:** Infrastructure may be prepared, but no item exists and no
purchase can occur until separate catalogue approval.

**Approval wording — empty:**

> I approve D7: the initial catalogue is empty; no items or prices are approved until a separate
> catalogue decision.

**Alternative:** Provide exact approved items, prices and descriptions. No placeholders.

## D8 — Zero-spend

**Status:** **APPROVED — date not supplied.** Owner evidence: “I confirm D8: Phase 8 implementation has $0 new spending.”

**Exact decision:** Confirm Phase 8 introduces $0 new spending.

**Approving means:** No paid APIs, subscriptions, infrastructure or paid services.

**Approval wording:**

> I confirm D8: Phase 8 implementation has $0 new spending.

## Decision distinctions

| Term | Meaning |
|---|---|
| V17 accepted as documentation baseline | Already completed; not D1 approval |
| Approving D1 | Ratifies V17 as the economy contract; does not authorize GATE-1 |
| Resolving D1–D8 | Completes the decision prerequisites for GATE-0 |
| Authorizing GATE-1 | Separate permission for local/staging implementation only |
| Authorizing GATE-2 | Separate production cutover and Wallet XP funding authorization |

No gate opens automatically.

## Post-GATE-1 ownership reconciliation

**Status:** APPROVED — date not supplied.

`reject_*` trigger helper functions and `economy_actor_id()` remain owned by `postgres`.
This supersedes the earlier expectation that all remaining Phase 8 functions must be owned by
`nabta_economy_controls`. No ownership migration is required and no object ownership may be
changed to satisfy the superseded expectation.

## Required decision sequence

1. Record D1 against V17 — **completed**.
2. Record D2–D4 — **completed**. Record D6 and D7 — **completed**. Record D8.
3. Resolve D5 — **completed: Path B.** Schema-only local/staging permitted without a timestamp,
   subject to separate GATE-1 authorization.
4. Record GATE-0 as met — **completed**.
5. Separately authorize GATE-1.
6. Implement and verify locally/staging.
7. Separately authorize GATE-2 for production cutover and funding.

## Final status

- D1: **APPROVED — date not supplied**
- D2: **APPROVED — date not supplied**
- D3: **APPROVED — date not supplied**
- D4: **APPROVED — date not supplied**
- D5: **APPROVED — Path B (funding deferred)**
- D6: **APPROVED — date not supplied**
- D7: **APPROVED — empty catalogue**
- D8: **APPROVED — date not supplied**
- GATE-0: **MET**
- GATE-1: **UNAUTHORIZED**
- GATE-2: **UNAUTHORIZED**
