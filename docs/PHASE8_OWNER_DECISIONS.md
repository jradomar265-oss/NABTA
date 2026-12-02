# NABTA — Phase 8 Owner Decisions (WP0)

**Status:** WP0 only. V17 is the accepted documentation baseline; D1 approval remains **PENDING / NOT APPROVED**.
**GATE-0:** **NOT MET.**
**GATE-1 / GATE-2:** **NOT AUTHORIZED.**
**Implementation:** **NOT STARTED.**

This root document is the plain-language WP0 decision record. The detailed canonical contract
remains `docs/phase8/ECONOMY_CONTRACT_V17.md`; the canonical decision log remains
`docs/phase8/PHASE8_OWNER_DECISIONS.md`. Nothing here changes either status.

## 1. What Phase 8 is proposing

Phase 8 is a **cosmetic XP shop**. It is not a second learning-XP formula and not a way to
spend assessment XP.

The proposal creates two separate balances:

1. **Learning XP** — the existing `xp_transactions` ledger and `profiles.xp`. It drives levels,
   learning progress and class leaderboards. It is never reduced by a purchase.
2. **Wallet XP** — a new cosmetic currency funded only by approved future assessment events.
   It can buy cosmetic items but cannot be converted back into Learning XP.

No wallet or shop object exists yet. No XP formula, ledger row or balance is changed by this
WP0 document.

## 2. Decision table

| ID | Decision | Recommendation | Owner approval |
|---|---|---|---|
| D1 | Approve V17 economy contract | Approve | **REQUIRED — PENDING** |
| D2 | Same-signature `submit_challenge` wrapper | Approve | **REQUIRED — PENDING** |
| D3 | Add `assessment_submission_id` linkage | Approve | **REQUIRED — PENDING** |
| D4 | Revoke old core execution | Approve | **REQUIRED — PENDING** |
| D5 | Wallet activation UTC timestamp | Owner supplies exact value | **REQUIRED — PENDING** |
| D6 | Permanent MVP award exclusions | Approve | **REQUIRED — PENDING** |
| D7 | Empty catalog vs catalog/prices | Approve empty-catalog deferral | **REQUIRED — PENDING** |
| D8 | $0 new spending | Confirm | **REQUIRED — PENDING** |

## 3. D1 — Approve V17 economy contract

**Simple meaning:** Agree that V17 is the Phase 8 rulebook.

**Options:**

- Approve V17 as written.
- Approve with named changes.
- Reject or defer Phase 8.

**Recommended:** Approve V17.

**Technical consequences:** Unlocks implementation planning. It does not itself create tables,
fund wallets, authorize GATE-1, or permit production use.

**Security/financial implications:** Defines a cosmetic-only currency and prevents Learning XP
from being spent. Rejecting leaves Phase 8 blocked.

**Dependencies:** Foundation for D2–D8.

**Owner approval required:** Yes.

## 4. D2 — Same-signature `submit_challenge` wrapper

**Simple meaning:** Keep the existing student submission call working, but route it through a
controlled wrapper that records the exact assessment event.

**Options:**

- Approve the wrapper and rename the existing function to `submit_challenge_core`.
- Reject; no exact wallet funding path exists.

**Recommended:** Approve.

**Technical consequences:** The Phase 6 function object is renamed; grading/validation logic is
unchanged. The wrapper is `SECURITY DEFINER`, fixed search path, authenticated-only, and
preserves the original response shape.

**Security/financial implications:** Prevents an unrecorded direct path from creating assessment
XP without the approved event link. A partial cutover could break submissions.

**Dependencies:** D1, D3, D4, GATE-1.

**Owner approval required:** Yes.

## 5. D3 — `xp_transactions.assessment_submission_id`

**Simple meaning:** Store which exact submission produced each future assessment XP row.

**Options:**

- Approve nullable column and set it in the Phase 6 write path.
- Reject; exact wallet funding becomes impossible to prove.

**Recommended:** Approve.

**Technical consequences:** New future rows carry the submission ID; historical rows remain
`NULL` and excluded. Enables a composite FK from assessment events to XP/submission/student.

**Security/financial implications:** Prevents attaching wallet funding to the wrong attempt or
inventing a link from student + assessment alone.

**Dependencies:** D1, D2, D4.

**Owner approval required:** Yes.

## 6. D4 — Old core permission revocation

**Simple meaning:** After the wrapper exists, close the old direct submission route so every
student submission goes through the controlled path.

**Options:**

- Revoke execute from `PUBLIC`, `anon`, `authenticated`, `service_role`; retain database-owner
  maintenance access.
- Keep the old path open; wallet events can be bypassed.

**Recommended:** Revoke.

**Technical consequences:** Must happen in the same cutover as the wrapper. Database owner
retains access for migrations and tests.

**Security/financial implications:** Prevents hidden XP awards without an event. Revoking too
early breaks challenge submissions.

**Dependencies:** D2, D3, GATE-1.

**Owner approval required:** Yes.

## 7. D5 — Wallet activation timestamp

**Simple meaning:** Choose the exact moment when assessment activity starts becoming eligible
to fund Wallet XP.

**Options:**

- Supply an exact UTC timestamp in ISO 8601 `Z` form.
- Defer funding; schema preparation may proceed only if separately authorized.

**Recommended:** Do not choose a timestamp by engineering. The owner must supply it immediately
before the first production funding release.

**Technical consequences:** `wallet_funding_started_at` is a fixed boundary. Both the
submission time and the XP creation time must be at or after it.

**Security/financial implications:** Prevents historical XP conversion and late/backfilled
completions from receiving wallet funds. A wrong boundary creates unfair balances.

**Dependencies:** D1–D4, D6; GATE-1 for local testing, GATE-2 for production activation.

**Owner approval required:** Yes — exact timestamp.

### Required format

```text
YYYY-MM-DDTHH:MM:SSZ
```

Example only of shape (not a chosen value):

```text
2026-12-01T00:00:00Z
```

**Do not use** a local time, a date without time, a timezone offset such as `+04:00`, a release
date, or “immediately before launch.” Those do not satisfy D5.

## 8. D6 — Permanent MVP award exclusions

**Simple meaning:** Decide which XP never becomes Wallet XP.

**Options:**

- Permanently exclude historical, late, backfilled, ambiguous and competition awards.
- Attempt historical conversion or broader inclusion; this expands scope and risk.

**Recommended:** Approve the exclusion.

**Technical consequences:** No event/backfill is created for excluded rows. Those remain
Learning XP only.

**Security/financial implications:** Prevents retroactive conversion, protects Phase 7
competition reversals, and keeps wallet funding auditable.

**Dependencies:** D1, D3, D5.

**Owner approval required:** Yes.

## 9. D7 — Initial catalog and prices

**Simple meaning:** Decide whether the shop opens with real cosmetic products/prices.

**Options:**

- Approve infrastructure preparation with an **empty catalog**; launch items/prices later.
- Approve a specific catalog and prices now.

**Recommended:** Approve empty-catalog deferral. No placeholder products or prices should be
invented.

**Technical consequences:** Schema/RPC/RLS can be prepared, but no purchase can occur. Shop UI
stays an empty state until a separate catalog approval.

**Security/financial implications:** Avoids unauthorized product/pricing decisions and avoids
shipping fake rewards.

**Dependencies:** D1, GATE-1; purchase testing needs disposable fixtures, not production items.

**Owner approval required:** Yes — state “empty catalog” or provide catalog/prices.

### Inconsistency to flag

The canonical D7 section is titled **“Initial cosmetic catalog and prices”** but recommends an
**empty-catalog deferral**. That is internally consistent only if “price” means the future
pricing mechanism, not actual launch prices. The owner must explicitly approve **empty
catalog** to avoid treating deferred pricing as approved products.

## 10. D8 — Zero-spend implementation commitment

**Simple meaning:** Confirm Phase 8 introduces no new paid services or recurring cost.

**Options:**

- Confirm **$0 new spending**.
- Approve a specific paid dependency separately.

**Recommended:** Confirm $0.

**Technical consequences:** No paid infrastructure, API or subscription may be added.

**Security/financial implications:** Prevents unapproved charges and vendor lock-in.

**Dependencies:** D1.

**Owner approval required:** Yes.

## 11. GATE-0 verification

GATE-0 requires:

1. D1–D8 explicitly resolved.
2. D5 exact UTC timestamp supplied.
3. No unresolved blocker.
4. Phase 7 remains closed and unchanged.
5. V17 is the reviewed baseline.

### Repository audit

| Prerequisite | Status | Evidence |
|---|---|---|
| V17 contract exists | PASS | `docs/phase8/ECONOMY_CONTRACT_V17.md` |
| D1 explicitly approved | **FAIL** | PENDING |
| D2 explicitly approved | **FAIL** | PENDING |
| D3 explicitly approved | **FAIL** | PENDING |
| D4 explicitly approved | **FAIL** | PENDING |
| D5 exact UTC timestamp | **FAIL** | No timestamp exists; D5 PENDING |
| D6 explicitly approved | **FAIL** | PENDING |
| D7 explicitly approved (empty catalog or catalog) | **FAIL** | PENDING |
| D8 explicitly approved | **FAIL** | PENDING |
| No unresolved architectural blocker | **FAIL** | D1–D8 unresolved |
| Phase 7 closed and unchanged | **PASS** | Phase 7 closure documented; no Phase 8 changes |
| No Phase 8 implementation started | **PASS** | No wallet/shop objects or code |
| GATE-0 authorized | **FAIL** | Not authorized |

**GATE-0 overall: FAIL / NOT MET.**

Missing before GATE-0 can be ready:

- explicit D1–D8 decisions;
- exact D5 UTC timestamp;
- explicit empty-catalog or catalog decision for D7;
- owner approval of the decision record.

## 12. What must be approved before GATE-1

GATE-1 separately authorizes **local/staging implementation only**. It does not authorize
production deployment, Wallet XP funding, or shop launch.

Before GATE-1:

- D1–D6 and D8 explicitly approved;
- D7 explicitly approved as empty catalog or replaced with approved catalog;
- exact D5 timestamp supplied;
- GATE-0 recorded as met;
- GATE-1 explicitly authorized.

GATE-2 remains later and separate for production cutover and funding activation.

## 13. Exact questions for the owner

Please answer each explicitly:

1. **D1:** Approve V17 as the Phase 8 contract? Yes / No / Revise.
2. **D2:** Approve the same-signature `submit_challenge` wrapper? Yes / No.
3. **D3:** Approve `xp_transactions.assessment_submission_id` and the Phase 6 write-path
   exception? Yes / No.
4. **D4:** Approve revoking old-core execute from client roles, retaining database-owner
   access? Yes / No.
5. **D5:** Supply the exact activation timestamp in `YYYY-MM-DDTHH:MM:SSZ` format, or explicitly
   defer funding activation.
6. **D6:** Approve permanent exclusion of historical, late, backfilled, ambiguous and
   competition awards from Wallet XP? Yes / No.
7. **D7:** Approve an **empty catalog** until a separately approved catalog/prices, or provide
   the catalog/prices now.
8. **D8:** Confirm **$0 new spending** for Phase 8? Yes / No.
9. **GATE-1:** After D1–D8, explicitly authorize local/staging implementation? Yes / No.

No decision is inferred from this document.

## 14. Confirmation

- WP0 only.
- No wallet/shop implementation.
- No migrations or schema changes.
- No XP formula, ledger or balance changes.
- No purchase RPCs or wallet balances.
- No chapter or RLS changes.
- No production funding.
- No paid API calls.
- No commits, pushes, resets or stashes.
