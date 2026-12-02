# Phase 8 + Premium Onboarding + Icon Progress

**Date:** 2026-11-24
**Status:** Phase 8 implementation package prepared; onboarding and icons implemented in local code.
**Phase 8:** NOT AUTHORIZED. No XP economy code, tables or balances changed.

## 1. Phase 8 continuation

Reviewed:

- `docs/XP_SHOP_PHASE8_AUDIT.md`
- `docs/phase8/ECONOMY_CONTRACT_V1.md` Revision 9
- `docs/phase8/PHASE8_OWNER_DECISIONS.md`
- `docs/phase8/PHASE8_IMPLEMENTATION_PLAN.md`

Revision 9 remains **FINAL PROPOSED — NOT APPROVED**. D1–D8 remain PENDING. GATE-0,
GATE-1 and GATE-2 are not authorized.

No XP shop tables, RPCs, migrations, deductions or wallet balances were created.

## 2. Implementation package

Created:

- `docs/PHASE8_IMPLEMENTATION_PACKAGE.md`

It defines:

- unresolved owner decisions;
- two-balance model;
- proposed tables and constraints;
- RLS/grants;
- atomic idempotent purchase RPC;
- inventory/purchase history;
- reconciliation;
- student/teacher UX;
- security/concurrency tests;
- exact remaining approvals.

## 3. Onboarding architecture

The current server-side authorization was preserved:

- Supabase Auth session required.
- New users default to student role.
- Student onboarding requires a valid six-character classroom code.
- `join_classroom_by_code()` remains the only membership path.
- Student layout blocks unonboarded/classless users.
- Teachers remain administrator-provisioned.

New flow:

1. Welcome — NABTA growth identity, progress indicator.
2. Profile — display name and growth marker.
3. Classroom — secure join code.
4. Ready — completion screen and dashboard entry.

Profile-step persistence uses `saveOnboardingProfile`; classroom completion uses
`completeStudentRegistration`, then redirects to `/onboarding/complete`.

## 4. Screens and components changed

- `src/app/onboarding/page.tsx` — premium onboarding shell and auth gate.
- `src/app/onboarding/onboarding-flow.tsx` — three-step client flow.
- `src/app/onboarding/complete/page.tsx` — ready-to-grow screen.
- `src/app/actions/learning.ts` — profile-step action and completion redirect.
- `src/components/ui/icon.tsx` — NABTA growth icon family.
- `src/components/auth/oauth-buttons.tsx` — official Google mark.
- `src/app/auth/continue/page.tsx` — Google-only pre-consent copy.

No birthday collection was added; the schema/product does not require it.

## 5. Icon system

Extended the existing 24 px / 1.8 stroke / round-cap icon family with:

- `sun`
- `sprout`
- `seedling`
- `flower`
- `tree`
- `water`
- `growth`
- `gift`
- `school`

Existing `leaf`, `trophy`, `progress`, `book` and `star` remain part of the same family.
Icons use `currentColor` and are compatible with light/dark surfaces. No emoji is used as a
primary product icon.

## 6. Google SVG

`src/components/auth/oauth-buttons.tsx` now renders the official four-color Google “G” SVG
(blue, green, yellow, red) at 18 px. The label remains exactly **“Continue with Google.”**
The button has a white background and NABTA focus ring for light/dark compatibility.

No text “G”, generic circle icon or emoji is used.

## 7. Google redirect mismatch diagnosis

The application code calls:

```ts
supabase.auth.signInWithOAuth({
  provider: "google",
  options: { redirectTo: `${origin}/auth/callback` },
})
```

That is correct. `Error 400: redirect_uri_mismatch` is a Google Cloud OAuth client
configuration error, not an application callback bug.

For the hosted Supabase project `syihlkyrppoxzajjuplu`, register this **exact** Google
Authorized redirect URI:

```text
https://syihlkyrppoxzajjuplu.supabase.co/auth/v1/callback
```

Do not put the NABTA `/auth/callback` URL in Google Cloud. The NABTA callback belongs in
Supabase’s allowed redirect URLs:

```text
http://localhost:3000/auth/callback
https://<production-domain>/auth/callback
```

If using the local Supabase stack, Google Cloud must instead contain:

```text
http://127.0.0.1:54321/auth/v1/callback
```

Also verify the Google OAuth client is a **Web application**, and its authorized JavaScript
origins include the NABTA origins.

Google live OAuth remains **NOT VERIFIED** because provider credentials were not configured
for this test.

## 8. Security review

- No client role selection.
- No teacher self-registration.
- Student access still requires a valid classroom membership.
- No RLS changes.
- No service-role key in browser.
- No XP or chapter changes.
- OAuth callback remains generic.
- Supabase OAuth Server `/auth/authorize` remains intact.
- Apple remains removed and disabled.

## 9. Test results

| Test | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS — 0 errors, 29 warnings |
| `npm run build` | PASS |
| `/register` after Apple removal | PASS — Google only |
| Premium onboarding browser flow | **NOT VERIFIED** — QA login did not complete in browser |
| Student join-code browser flow | **NOT VERIFIED** |
| Google live OAuth | **NOT VERIFIED** — credentials missing |
| Google icon render | Build-level PASS; visual **NOT VERIFIED** |
| Mobile onboarding | **NOT VERIFIED** |
| Light/dark icon rendering | Build-level only; visual **NOT VERIFIED** |
| Existing teacher access | Unchanged by design; not rerun |

A disposable QA auth account was created for the onboarding test but the browser sign-in did
not complete, so the flow was not claimed as passing. The account was deleted afterward.

## 10. Remaining manual configuration

1. Register the exact Supabase callback in Google Cloud.
2. Add NABTA `/auth/callback` origins to Supabase redirect allowlist.
3. Configure Google client ID/secret in Supabase.
4. Retest Google sign-in with a real account.
5. Visually test onboarding and icons on mobile and desktop.
6. Approve D1–D8 and GATE-1 before Phase 8 implementation.

## 11. Approvals still required

- D1–D8 explicitly approved.
- GATE-1 for non-production Phase 8 implementation.
- D5 exact UTC activation timestamp.
- GATE-2 separately for production cutover/funding.
- Catalog/prices separately if D7 is not an empty-catalog deferral.

## 12. Data and Git

- No database migration or XP change.
- Profiles: 4; XP rows: 6; mismatches: 0.
- No paid API requests.
- Branch: `ui/brainly-v2`
- HEAD: `a75ada0`
- Working tree: see final status below.
- No commit or push.
