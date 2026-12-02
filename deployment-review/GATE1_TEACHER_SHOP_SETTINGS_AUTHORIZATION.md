# GATE-1 Extension Review — Teacher Classroom Shop Settings UI

**Status: AUTHORIZATION REQUIRED. No approval is recorded here.**

## 1. Current GATE-1 scope

`docs/phase8/PHASE8_OWNER_DECISIONS.md` records:

- D1–D8: **APPROVED**
- GATE-0: **MET**
- GATE-1: **NOT AUTHORIZED**
- GATE-2: **NOT AUTHORIZED**

`docs/phase8/PHASE8_IMPLEMENTATION_PLAN.md` defines GATE-1 as local/staging authorization for tables, columns, constraints, indexes, RLS, grants, wallet provisioning, catalog/status views, wrapper/core, event triggers, purchase RPCs and tests. It does not authorize production deployment, funding or production shop activation.

No current owner record authorizes a teacher settings UI. Prior student-side UI work does not extend GATE-1 to a teacher surface.

## 2. Additional approval required

An explicit **GATE-1 UI extension** limited to local/non-production implementation of a teacher-only Classroom Shop Settings interface.

It must be separately recorded by the owner. It must not be inferred from D1–D8, the student-side UI, or the existing RPC.

## 3. Proposed UI scope

Add a panel to the existing teacher classroom page:

- Read the current `classroom_shop_settings` row for the classroom.
- Show **Shop off** when no row exists or `shop_enabled = false`.
- Show **Shop on** when `shop_enabled = true`.
- Provide one explicit toggle action:
  - Enable classroom shop
  - Disable classroom shop
- Require a confirmation step before changing the setting.
- Show loading, error, unauthorized and success states.
- Keep the setting default-off.
- Do not add student balances, inventory, catalogue, purchases or XP data to the panel.

## 4. Existing RPC and permissions

### Read

`public.classroom_shop_settings`

- RLS policy `classroom_settings_select_teacher` permits the owning teacher to select.
- Student-side settings visibility is not proposed.

### Write

```sql
public.set_classroom_shop_enabled(
  p_classroom_id uuid,
  p_enabled boolean
) returns void
```

Contract from migrations 033/037/039:

- `SECURITY DEFINER`
- fixed empty `search_path`
- owned by `nabta_economy_controls`
- execute granted to `authenticated`
- public/anon/service_role execute revoked
- actor resolved through `public.economy_actor_id()` from JWT `sub`
- rejects unauthenticated callers
- advisory lock keyed to the classroom
- requires `classrooms.teacher_id = actor`
- upserts only `classroom_id`, `shop_enabled`, `updated_by`, `updated_at`

No new RPC, SQL, migration or RLS policy is required.

## 5. UI-only versus database/economy work

### UI-only work proposed

- Teacher settings panel.
- Server action or form handler that calls the existing RPC.
- Existing teacher ownership check before rendering.
- Error/loading/confirmation states.
- Local tests using mocks.
- No database behavior change.

### Not included and still blocked

- Any RPC, SQL, migration, RLS, grant, role or ownership change.
- Wallet funding or Wallet XP awards.
- Catalogue items or prices.
- Purchases.
- Student balance or inventory mutation.
- Public D2/D4 submission cutover.
- Production deployment.
- GATE-1 or GATE-2 status changes.

## 6. Authorization checks

The implementation must enforce:

1. `requireRole("teacher")` on the page.
2. Classroom query scoped by `.eq("teacher_id", user.id)`; non-owners receive not-found.
3. RPC remains the final ownership enforcement; UI checks are defence in depth.
4. Server action validates classroom UUID and boolean input.
5. No client-supplied teacher ID is trusted.
6. No service-role client in the UI path.
7. RLS remains the read boundary.
8. Errors do not expose internal details.

## 7. Safety boundaries

- Local/non-production only.
- `AI_PROVIDER=mock` remains unchanged.
- No database connection or mutation during this authorization review.
- No catalogue or purchase action.
- No wallet funding or XP award.
- No production activation.
- No changes to owner decisions or authorization records.
- No commit or push without separate instruction.

## 8. Proposed owner approval statement

> I authorize a GATE-1 extension for local/non-production implementation of a teacher-only Classroom Shop Settings UI in the existing teacher classroom page. The scope is limited to reading the owning teacher’s `classroom_shop_settings`, displaying the current off/on state, and toggling it through the existing `public.set_classroom_shop_enabled(uuid, boolean)` RPC with confirmation and ownership/error states, plus local tests. No SQL, migrations, RPCs, RLS policies, grants, roles, catalogue, purchases, wallet funding, XP awards or student data changes are authorized. The overall GATE-1 and GATE-2 production statuses remain unchanged, and Production remains NO-GO.

**Owner decision: ACCEPT / REJECT / REVISE — to be recorded by the owner only.**

## 9. Verdict

The feature is **UI-only against an existing RPC**, but it is **not currently authorized**.

Implementation must wait for an explicit GATE-1 extension. No approval is assumed or recorded by this report.
