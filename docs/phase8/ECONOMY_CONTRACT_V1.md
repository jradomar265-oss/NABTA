# NABTA — Phase 8 Economy Contract V1

**Revision 9 — FINAL PROPOSED — NOT APPROVED.**
**Status:** Awaiting owner review. Phase 8 implementation **NOT STARTED**.
**Phase 7:** **COMPLETE & CLOSED**, owner-approved **2026-11-24**.

Revision history:

- Revision 3: two-balance proposal with direct assessment-XP trigger.
- Revision 4: proposed exact assessment events; wrapper feasibility audit.
- Revision 5: same-signature wrapper, event funding, permission closure, test matrix.
- Revision 6: wallet provisioning, idempotency races, event integrity, RLS/grants,
  activation immutability.
- Revision 7: event eligibility enforcement, classroom-shop view, exact submission→XP
  linkage, wallet source/direction CHECKs, null-auth rejection, RLS predicates.
- Revision 8: conditional catalog visibility, deterministic multi-classroom shop rule,
  excluded-event validation, authoritative amount clarification.
- **Revision 9:** final correction pass: explicit SECURITY DEFINER/owner/search-path and
  function ACL matrix, profile→settings→wallet lock ordering, shop-disable serialization,
  and existing-idempotency resolution before current eligibility checks. Revision 8 is
  superseded.

No table, RPC, trigger, grant, view or protection described here exists yet unless
explicitly identified as current system behavior.

## 1. Balances

### Learning XP

- Canonical ledger: `xp_transactions`.
- Materialized balance: `profiles.xp`.
- Drives levels, academic progress and assessment-only `class_top10()`.
- Never reduced by shop purchases.
- Phase 7 competition settlement/reversal behavior remains unchanged.

### Wallet XP

- New append-only `wallet_transactions` ledger.
- New materialized table `student_wallets`:
  - `student_id` primary key/FK to `profiles(id)`;
  - `wallet_xp` integer not null default 0 check >= 0.
- Cosmetic purchases only; cannot convert to Learning XP.
- Ignored by levels and `class_top10()`.

## 2. Exact assessment linkage

### Existing gap

`submit_challenge()` currently inserts assessment XP with
`source_type='assessment'`, `source_id=p_assessment`. It does **not** store the exact
`submission_id` on the XP row. Matching only student + assessment is insufficient to prove
which submission produced the XP.

### Smallest safe proposal

Add to `xp_transactions`:

```text
assessment_submission_id uuid null references submissions(id) on delete restrict
unique (id, assessment_submission_id, student_id)
```

The Phase 6 write path sets this column to its existing `v_submission` when inserting
assessment XP. This is a **one-column Phase 6 write-path change**, not a change to grading,
validation, scoring, achievements or response logic. It requires explicit owner approval as
a Phase 6 interface exception.

Existing/historical assessment XP rows keep `assessment_submission_id = null` and are never
backfilled or wallet-funded.

### Event linkage

`assessment_award_events` contains:

```text
id uuid primary key
student_id uuid not null references profiles(id) on delete restrict
assessment_id uuid not null references assessments(id) on delete restrict
submission_id uuid not null unique references submissions(id) on delete restrict
xp_transaction_id uuid not null unique references xp_transactions(id) on delete restrict
completed_at timestamptz not null
awarded_at timestamptz not null
eligibility_status text not null default 'eligible'
  check (eligibility_status in ('eligible','excluded_review'))
created_at timestamptz not null default now()
```

Enforce exact linkage with a composite FK:

```text
assessment_award_events (xp_transaction_id, submission_id, student_id)
  references xp_transactions (id, assessment_submission_id, student_id)
```

Event insert validation additionally requires:

- submission belongs to the event’s student and assessment;
- XP belongs to the same student, `source_type='assessment'`,
  `source_id=assessment_id`, `entry_type='credit'`,
  `reversal_of is null`, `competition_award_id is null`;
- **the authoritative amount is `xp_transactions.amount`; the event has no amount column
  and must not duplicate it**;
- `submission.submitted_at >= activation` and `xp.created_at >= activation`;
- one event per submission and per XP transaction.

Validation runs for **every** event regardless of `eligibility_status`. An
`excluded_review` event must still have valid exact links and timestamps; it simply never
funds Wallet XP.

FKs use `ON DELETE RESTRICT`; event history cannot be erased by deleting submissions, XP or
profiles.

## 3. Wallet provisioning

### Existing profiles

```sql
insert into student_wallets (student_id, wallet_xp)
select id, 0 from profiles
on conflict (student_id) do nothing;
```

### Future profiles

An `AFTER INSERT` trigger on `profiles` creates a zero wallet row with
`ON CONFLICT DO NOTHING`, in a controlled `SECURITY DEFINER` function with fixed
`search_path`.

### Lifecycle

- `student_wallets.student_id` references `profiles(id)`.
- Delete behavior: **RESTRICT**; purchase and ledger history is preserved.
- No client DELETE/UPDATE/INSERT grants.
- New wallets always start at zero; no historical conversion.

## 4. Same-signature wrapper replacement

### Proposed Phase 6 interface exceptions

1. Rename the existing `submit_challenge` to `submit_challenge_core`.
2. Add `xp_transactions.assessment_submission_id` and set it in the core’s assessment XP
   insert.
3. Create a new public `submit_challenge(uuid,jsonb)` wrapper.
4. Preserve the original core response and errors.

The core’s grading and validation logic remains unchanged. The two object/column changes are
proposed interface exceptions requiring owner approval.

### Migration order, one transaction

1. Rename core.
2. Immediately revoke core execute from `PUBLIC`, `anon`, `authenticated`, `service_role`.
3. Add `assessment_submission_id` linkage column and uniqueness.
4. Update the core’s assessment XP insert to set the exact submission ID.
5. Create the wrapper.
6. Revoke wrapper execute from `PUBLIC`, `anon`.
7. Grant wrapper execute to `authenticated`.
8. Reload PostgREST schema cache.
9. Verify effective privileges for `anon`, `authenticated`, `service_role` and owner.

Database owner/postgres retains access for migrations and maintenance. Service-role/
database-owner awards create no event and remain excluded.

### Wrapper security definition

`public.submit_challenge(uuid,jsonb)` is:

- `SECURITY DEFINER`;
- owned by the database migration owner (`postgres`), not an application role;
- declared with `SET search_path = ''` and fully qualified object references;
- executable only by `authenticated`;
- prohibited from accepting a student ID parameter.

Because the core resolves `auth.uid()` from the caller’s JWT, the wrapper cannot impersonate
another student. The wrapper’s null check runs before the core call.

### Wrapper behavior

```text
if auth.uid() is null:
  raise exception 'not authenticated'

v_result := public.submit_challenge_core(p_assessment, p_answers)

submissionId := (v_result->>'submissionId')::uuid
xpAwarded := (v_result->>'xpAwarded')::integer

validate submissionId UUID, xpAwarded integer >= 0

select exact submission
where id=submissionId and student_id=auth.uid() and assessment_id=p_assessment
strict

if xpAwarded = 0:
  return v_result

select exact XP row
where student_id=auth.uid()
  and assessment_submission_id=submissionId
  and source_type='assessment'
  and source_id=p_assessment
  and entry_type='credit'
  and reversal_of is null
  and competition_award_id is null
strict

validate xp.amount = xpAwarded
validate submission.submitted_at >= activation
validate xp.created_at >= activation

insert assessment_award_event
using exact submission/xp/timestamps and eligibility_status='eligible'
returning id
strict

return v_result unchanged
```

Core errors propagate unchanged. Null authentication fails before core. Missing/mismatched
submission, XP row or event aborts the whole transaction with a distinct wrapper error.

### Atomicity

Core call, XP linkage, event insert and event-trigger wallet credit occur in one outer
transaction. Failure rolls back submission, answers, XP, profile, achievements, event,
wallet credit and balance.

### No alternate student path

- Core is not executable by clients or service role.
- Wrapper is the only authenticated student entry point.
- No client can insert assessment XP or event rows directly.
- Existing Phase 5 tests call the same `submit_challenge` name and exercise the wrapper.

## 5. Privileged functions, permissions and Phase 5 compatibility

Current pre-Phase-8 ACL is `PUBLIC/anon/authenticated` executable; revoking only
authenticated is insufficient. Every privileged function below is created by the migration
owner, and every `SECURITY DEFINER` function uses a fixed empty or explicit
`search_path` with fully qualified references.

| Function/view | Mode | Trusted owner | Execute boundary |
|---|---|---|---|
| `public.submit_challenge(uuid,jsonb)` | SECURITY DEFINER | migration owner (`postgres`) | revoke `PUBLIC, anon`; grant `authenticated` |
| `public.submit_challenge_core(uuid,jsonb)` | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon, authenticated, service_role`; owner only |
| `public.purchase_shop_item(uuid,text)` | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon`; grant `authenticated` |
| `public.set_classroom_shop_enabled(uuid,boolean)` | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon`; grant `authenticated` |
| wallet provisioning trigger function | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon, authenticated, service_role`; trigger only |
| event validation trigger function | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon, authenticated, service_role`; trigger only |
| event funding trigger function | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon, authenticated, service_role`; trigger only |
| activation guard trigger function | SECURITY DEFINER | migration owner | revoke `PUBLIC, anon, authenticated, service_role`; trigger only |
| internal helper functions | SECURITY DEFINER | migration owner | no client execute; explicit revoke from all client roles |
| `student_shop_items` view | security-definer view | migration owner | grant `SELECT` to `authenticated`; no table access |
| `classroom_shop_status` view | security-definer view | migration owner | grant `SELECT` to `authenticated`; no table access |

Table privileges:

- `REVOKE ALL` from `PUBLIC` and `anon` on all wallet, event, shop, settings and inventory
  tables/views.
- Revoke direct INSERT/UPDATE/DELETE from `authenticated` on all wallet/event/shop tables.
- Grant only the own-record SELECT privileges listed in Section 12.
- `classroom_shop_settings` and `shop_items` have no direct authenticated table grants.
- Internal helper/trigger execution is not exposed to clients.

Test setup:

- `economy_config` contains the approved activation row.
- Every fixture profile has a `student_wallets` row.
- Existing Phase 5 tests call the same function name and still receive the same
  success/error behavior.
- Production funding rules are not bypassed for tests.

## 6. Wallet funding trigger

Two database triggers protect the event path, not application logic:

1. `BEFORE INSERT` validation trigger on `assessment_award_events`:
   - runs for **all** `eligibility_status` values;
   - verifies exact submission, XP transaction, student and assessment linkage;
   - verifies `xp.amount` is positive and matches the authoritative amount;
   - verifies both timestamps satisfy activation;
   - rejects missing/mismatched/orphan links;
   - rejects duplicate submission or XP events.
2. `AFTER INSERT` funding trigger:
   - returns immediately unless `NEW.eligibility_status='eligible'`;
   - rechecks exact event/XP/submission/student/assessment links;
   - creates exactly one wallet credit;
   - never creates a credit for `excluded_review`.

Funding steps:

1. Select linked event, submission and XP `FOR SHARE`/`FOR UPDATE` as appropriate.
2. Reject if the event is not eligible or any link/student/assessment/amount/timestamp is
   invalid.
3. Insert one `wallet_transactions` credit:
   - `source_type='assessment_award_event'`;
   - `source_id=event.id`;
   - `entry_type='credit'`;
   - **amount = `xp_transactions.amount`**, the authoritative amount.
4. Unique `(student_id, source_type, source_id)` prevents duplicate credit.
5. Lock `student_wallets` `FOR UPDATE`.
6. Only if the wallet credit insert succeeds, increment `wallet_xp`.
7. Missing wallet row, malformed event or invalid amount raises and rolls back.
8. Propagate errors; fixed `search_path`; no client execute.

No trigger on `xp_transactions`. No second funding path.

## 7. Activation configuration

`economy_config`:

```text
singleton boolean primary key default true check (singleton)
wallet_funding_started_at timestamptz not null
created_at timestamptz not null default now()
```

- Exactly one row; primary key prevents more.
- Migration inserts the owner-approved instant as `timestamptz`.
- No authenticated/anon grants.
- `BEFORE UPDATE OR DELETE` guard raises for every role except the controlled migration
  owner; immutable after creation.
- No timestamp or timezone is invented here.
- Both `completed_at` and `awarded_at` must be `>= wallet_funding_started_at`.

## 8. Shop catalog and secure classroom visibility

Cosmetic-only, centrally priced:

- avatar accessories;
- profile themes;
- cosmetic badges/titles.

Excluded: XP boosts, competitive advantages, loot boxes/random rewards, real-money
purchases, consumables and public spending rankings.

```text
shop_items
  id, code unique, title, description, kind,
  price_wallet_xp > 0, active, asset_key, metadata, created_at
```

`classroom_shop_settings` is **not directly readable by students**:

```text
classroom_id PK/FK
shop_enabled boolean not null default false
updated_by uuid not null references profiles(id)
updated_at timestamptz not null default now()
```

Teacher updates use a server-side RPC:

```text
set_classroom_shop_enabled(p_classroom_id uuid, p_enabled boolean)
```

It requires an authenticated teacher who owns `p_classroom_id`; it sets
`updated_by=auth.uid()` and `updated_at=now()`. No direct teacher table UPDATE path is
required.

### Multiple classroom membership — deterministic rule

A student may belong to multiple classrooms. The shop has **no classroom parameter**.

The deterministic rule is:

> The student is shop-eligible if the student has at least one classroom membership whose
> `classroom_shop_settings.shop_enabled = true`.

This is an `EXISTS` predicate, not an ordering/winner selection. Consequences:

- one enabled classroom makes the central cosmetic catalog available;
- a disabled classroom never grants access by itself;
- the purchase RPC re-checks the same `EXISTS` predicate server-side;
- no classroom parameter is added, because catalog items are central and not
  classroom-specific;
- if class-specific catalogs are introduced later, a classroom parameter and item
  availability join must be designed separately.

This rule means a teacher cannot disable the shop for a student who is also in another
enabled classroom; that is an explicit consequence of central catalog + multi-class
membership.

### Student catalog visibility

Students must not read `shop_items` directly. They use a security-definer,
security-barrier view:

```sql
create view public.student_shop_items
with (security_invoker = false, security_barrier = true)
as
select i.id, i.code, i.title, i.description, i.kind,
       i.price_wallet_xp, i.asset_key, i.metadata, i.created_at
from public.shop_items i
where i.active = true
  and exists (
    select 1
    from public.classroom_memberships m
    join public.classroom_shop_settings s
      on s.classroom_id = m.classroom_id
    where m.student_id = auth.uid()
      and s.shop_enabled = true
  );
```

- Grant `SELECT` on `student_shop_items` to `authenticated`.
- `REVOKE ALL ON public.shop_items FROM authenticated, anon`.
- If the student has no enabled classroom, the view returns **zero rows**, including no
  item metadata, price, count or existence signal.
- The view returns no classroom IDs, teacher settings, audit fields or other students.
- No anon access.

### Classroom status view

Student access to enabled-state status uses:

```sql
create view public.classroom_shop_status
with (security_invoker = false, security_barrier = true)
as
select s.classroom_id, s.shop_enabled
from public.classroom_shop_settings s
where exists (
  select 1
  from public.classroom_memberships m
  where m.classroom_id = s.classroom_id
    and m.student_id = auth.uid()
);
```

- Grant `SELECT` on the view to `authenticated`; no direct table grants to students.
- `REVOKE ALL ON public.classroom_shop_settings FROM authenticated, anon`.
- View exposes only classroom ID and enabled state; no `updated_by`, audit fields or other
  classrooms.
- Teacher RPC is the only settings mutation path; it validates ownership and sets
  `updated_by` server-side.

Initial catalog and prices require separate owner approval.

## 9. Purchase transaction

```text
purchase_shop_item(p_item_id uuid, p_idempotency_key text)
```

### Common lock order

PostgreSQL foreign-key checks take implicit `KEY SHARE` locks on referenced profile rows.
The explicit order must therefore put the profile before the wallet:

```text
1. profiles: student caller row, FOR KEY SHARE
2. classroom_shop_settings: all current membership rows,
   FOR SHARE, ordered by classroom_id ascending
3. student_wallets: caller row, FOR UPDATE
4. shop_purchases / wallet debit / student_inventory
```

Assessment funding:

```text
core submission insert/XP/profile update
→ event insert
→ student_wallets FOR UPDATE
→ wallet credit/balance
```

Teacher shop toggle:

```text
teacher profile FOR KEY SHARE
→ target classroom_shop_settings FOR UPDATE
→ update updated_by/updated_at
```

Why this order:

- Purchase holds the student profile before wallet, so it cannot hold the wallet while
  waiting for the profile FK/key-share check.
- Assessment holds the profile via its XP update before event/wallet, so it cannot hold the
  wallet while waiting for the profile.
- Purchase locks all membership settings rows in ascending classroom order before wallet.
- Teacher toggle locks only its target setting after locking the teacher profile.
- No path locks wallet before profile/settings. No path locks inventory before wallet.
- Foreign-key checks for `shop_purchases.student_id`, `wallet_transactions.student_id`,
  `assessment_award_events.student_id` and inventory references are compatible with this
  profile-first order.

### Shop-disable serialization

`set_classroom_shop_enabled` takes `FOR UPDATE` on the target settings row after the teacher
profile lock. `purchase_shop_item` takes `FOR SHARE` on all current membership settings rows
before the wallet lock and rechecks the `EXISTS(enabled=true)` predicate after acquiring
those locks.

Deterministic result:

- If disable commits first, purchase recheck sees no enabled row and rejects.
- If purchase acquires shared settings locks first, disable waits; purchase commits against
  the state it validated, then disable commits.
- A purchase cannot rely on an enabled state that becomes invalid before its own commit.
- Multi-classroom rule remains: any one enabled membership makes the student eligible.
- If a new settings row is inserted concurrently, purchase either sees it or denies; it does
  not assume a newly enabled row.

### Idempotency ordering

Key: 8–128 characters, `[A-Za-z0-9._:-]`, per student; `NOT NULL`.

1. Validate key.
2. Before any current-item, price or shop-eligibility check, select an existing
   `shop_purchases` row for `(student_id, idempotency_key)`.
3. If found:
   - same `item_id`: return the original purchase and inventory result exactly; do **not**
     require the item to still be active, the price to be unchanged, or the shop to remain
     enabled;
   - different `item_id`: raise idempotency conflict; no debit/inventory.
4. For a genuinely new key:
   - lock the student profile `FOR KEY SHARE`;
   - lock all membership settings rows `FOR SHARE` in ascending classroom order;
   - recheck existing idempotency row (concurrent same-key race);
   - require at least one enabled classroom;
   - require active item and current server price;
   - require not already owned and sufficient wallet balance;
   - lock the wallet row `FOR UPDATE`;
   - insert purchase using `ON CONFLICT (student_id, idempotency_key) DO NOTHING`;
   - if no purchase row returned, re-read the existing purchase and resolve as step 3;
   - insert debit, decrement wallet, insert inventory atomically.
5. Concurrent same-key attempts serialize on the profile and unique key; one purchase and
   one debit survive.
6. No client price/balance/student ID trust.

## 10. Tables and constraints

```text
wallet_transactions
  id, student_id FK profiles(id) on delete restrict,
  amount > 0,
  entry_type in ('credit','debit'),
  source_type in ('assessment_award_event','shop_purchase'),
  source_id uuid not null,
  created_at,
  unique (student_id, source_type, source_id),
  check (
    (source_type='assessment_award_event' and entry_type='credit')
    or (source_type='shop_purchase' and entry_type='debit')
  )

shop_purchases
  id, student_id FK profiles(id) on delete restrict,
  item_id FK shop_items(id) on delete restrict,
  price_wallet_xp > 0,
  idempotency_key text not null,
  created_at,
  unique (student_id, idempotency_key)

student_inventory
  student_id FK profiles(id) on delete restrict,
  item_id FK shop_items(id) on delete restrict,
  purchase_id FK shop_purchases(id) on delete restrict,
  acquired_at,
  primary key (student_id, item_id)

assessment_award_events
  FKs as Section 2; composite XP/submission/student FK;
  unique submission_id and xp_transaction_id
```

`wallet_transactions` has no `idempotency_key`; purchase idempotency is owned by
`shop_purchases`. Wallet ledger has no delete/update grants; history is never deleted.

## 11. Reversals, refunds, competition independence

Competition XP is not Wallet-funded. Phase 7 `void_competition_award()` affects Learning XP
only and has no wallet branch. It cannot create negative Wallet XP or require wallet
reversal.

MVP has no ordinary refunds, no manual wallet adjustments, and no `admin_correction`
source type. Defective-purchase resolution is not implemented; it requires a separately
approved audited procedure.

Competition reversals remain independent of Wallet XP.

## 12. RLS and grants

Exact predicates and policies:

```text
student_wallets
  SELECT USING (student_id = auth.uid())
  no INSERT/UPDATE/DELETE policies

wallet_transactions
  SELECT USING (student_id = auth.uid())
  no INSERT/UPDATE/DELETE policies

assessment_award_events
  SELECT USING (student_id = auth.uid())
  no INSERT/UPDATE/DELETE policies

shop_purchases
  SELECT USING (student_id = auth.uid())
  no INSERT/UPDATE/DELETE policies

student_inventory
  SELECT USING (student_id = auth.uid())
  no INSERT/UPDATE/DELETE policies

shop_items
  no authenticated/anon table policy or grant; students use student_shop_items view

classroom_shop_status
  security-definer view filtered by classroom membership; no table policy for students

classroom_shop_settings
  RLS enabled; no authenticated/anon table grants; teacher RPC only
```

Tables:

```text
authenticated:
  student_wallets            SELECT own only
  wallet_transactions        SELECT own only
  assessment_award_events    SELECT own only
  shop_purchases             SELECT own only
  student_inventory          SELECT own only
  student_shop_items         SELECT when at least one enabled classroom
  classroom_shop_status      SELECT own classes only
  shop_items                 no direct access
  classroom_shop_settings    no direct access

anon: no access
service_role: no core execute; no normal student funding path
```

RLS enabled on every wallet/event/shop table. Direct INSERT/UPDATE/DELETE grants revoked
from `anon` and `authenticated`; there are no permissive `WITH CHECK` policies for those
operations. Internal SECURITY DEFINER functions are the only write paths. The teacher
settings RPC validates ownership and `updated_by`; no direct settings UPDATE policy is
provided. `class_top10()` remains assessment-only.

These are proposed protections, not existing behavior.

## 13. Reconciliation

```text
student_wallets.wallet_xp =
sum(wallet credits) - sum(wallet debits) >= 0
```

Also:

- every wallet credit maps to exactly one eligible event;
- every event maps to one exact submission, XP credit and student;
- every purchase has one debit and one inventory row;
- no duplicate event/credit/debit/purchase/inventory;
- no negative wallet;
- no competition wallet credit;
- Learning XP unchanged by purchases;
- Phase 7 reconciliation remains clean.

Queries must return zero mismatches for wallet and Learning XP separately.

## 14. Implementation sequence

1. Owner approves Revision 9 and the Phase 6 interface exceptions.
2. Migration:
   - `economy_config`;
   - `student_wallets`;
   - `wallet_transactions`;
   - `assessment_award_events`;
   - `xp_transactions.assessment_submission_id`;
   - `shop_items`;
   - `shop_purchases`;
   - `student_inventory`;
   - `classroom_shop_settings`;
   - `student_shop_items` view;
   - `classroom_shop_status` view;
   - constraints, indexes, RLS, grants.
3. Backfill wallet rows; add profile wallet-provisioning trigger.
4. Rename core; revoke core ACL; add XP linkage; create wrapper; grant wrapper; reload
   PostgREST.
5. Create event validation/funding trigger and activation guard.
6. Create atomic purchase RPC and teacher shop toggle RPC.
7. Minimal student shop UI.
8. Security, concurrency and reconciliation tests.
9. Phase 8 closure evidence.

## 15. Regression and verification matrix

### Existing tests

- `scripts/ai-learning/verify_phase5_lifecycle.sql`
- `scripts/ai-learning/verify_phase5_per_student.sql`
- `scripts/competitions/verify_016.sql`, `verify_017.sql`, `verify_018.sql`
- `npm run check:competitions`
- `npm run check:ai`
- TypeScript typecheck, lint, production build
- Phase 5 and Phase 6 regression suites
- Phase 7 closure/reconciliation evidence

### New tests required

- backfill: every existing profile has one zero wallet;
- future profile triggers one zero wallet;
- old core denied to `PUBLIC`, `anon`, `authenticated`, `service_role`;
- wrapper rejects null `auth.uid()`; anon denied;
- wrapper callable by authenticated students only;
- wrapper preserves original response and core errors;
- exact `assessment_submission_id` linkage on XP and event;
- event eligibility status `excluded_review` still validates all links and timestamps but
  never creates wallet credit;
- event positive and excluded-event negative funding tests;
- duplicate event/XP/wallet credit rejected;
- event FKs/deletes restrict; no orphan/mismatch;
- retake `xpAwarded=0` creates no event;
- atomic rollback on event/funding failure;
- concurrent submissions yield one XP, one event, one wallet credit;
- concurrent purchase/submission and purchase/purchase tests; no profile/wallet deadlock;
- teacher disable concurrent with purchase: disable-first denies, purchase-first commits
  before disable; multi-class enabled state;
- idempotent retry after item deactivation, price change and shop disablement returns the
  original purchase; different-item retry rejects;
- late/backfilled/ambiguous awards excluded;
- activation boundaries for both timestamps;
- config singleton, UPDATE/DELETE denial for authenticated and service role;
- catalog visibility: enabled classroom returns active items; disabled classroom returns
  zero rows; multiple memberships with one enabled returns items; all disabled returns zero;
  cross-classroom/unauthorized no leakage;
- purchase multi-class rule: one enabled membership permits purchase; all disabled denies;
  no classroom parameter bypass;
- student view own classroom only; cross-class returns no rows; teacher RPC own class only;
- settings direct table access denied; `updated_by` validation;
- wallet/event RLS and direct-DML denial;
- invalid source/direction combinations rejected;
- purchase same-key concurrency/retry; different parameters reject;
- insufficient balance/disabled/owned/inactive reject atomically;
- no negative wallet or duplicate inventory;
- purchases never change Learning XP;
- Phase 7 competition reversal independent of wallet;
- wallet and Learning XP reconciliation;
- `class_top10()` assessment-only.

## 16. Acceptance criteria

- No historical, competition, late, backfilled or ambiguous award funds Wallet XP.
- Only eligible events fund wallet; excluded events never do.
- Exact submission/XP/event linkage is database-enforced.
- One event per XP; one wallet credit per event.
- Wrapper/core preserve Phase 5 behavior.
- Null authentication rejected before core.
- Old student-accessible core path closed.
- Atomic rollback across submission/event/wallet.
- Student direct writes denied.
- Teacher default-off/own-class control; classroom settings not exposed.
- Purchase exactly-once, non-negative and idempotent.
- Purchases never change Learning XP.
- Phase 7 remains independent.
- Wallet and Learning XP reconcile independently.
- Zero new spending.

## 17. Owner decisions required

1. Approve same-signature wrapper replacement and Phase 6 interface exceptions.
2. Approve adding `xp_transactions.assessment_submission_id` and setting it in the core.
3. Approve old core revocation from `PUBLIC`, `anon`, `authenticated`, `service_role`
   while retaining database-owner/test access.
4. Set the exact wallet activation timestamp and timezone.
5. Confirm permanent MVP exclusion of historical, late, backfilled and ambiguous awards.
6. Approve initial cosmetic catalog and prices separately.
7. Confirm zero-spend Phase 8 execution.
8. Approve Revision 9 as the complete Phase 8 economy contract.

**Revision 9 is FINAL PROPOSED and not approved. No Phase 8 implementation has started.**
