# Authentication QA & Phase 8 Progress

**Date:** 2026-11-24
**Stage 1:** Complete for tested scope; remaining gaps listed.
**Stage 2:** Planning only; no Phase 8 implementation authorized.

## 1. Stage 1 results

| Test | Result |
|---|---|
| Actual UI registration with valid email | PASS — reached `/onboarding` |
| Welcome screen | PASS |
| Profile save | PASS — name/avatar persisted |
| Invalid classroom code | PASS — class step retained error |
| Valid classroom code | PASS — membership created |
| Completion screen | PASS — `/onboarding/complete` |
| Enter dashboard | PASS — `/student` |
| Duplicate join | PASS — exactly one membership |
| Empty code | NOT VERIFIED — native required validation only |
| Back/forward | NOT VERIFIED |
| Refresh/resume | PARTIAL — profile persisted; resume class logic added |
| Close/reopen | NOT VERIFIED |
| Existing student login | NOT VERIFIED in final pass |
| Student logout | NOT VERIFIED |
| Unauth `/student` | PASS — 307 to login |
| Teacher login | PASS — `/teacher` |
| Google sign-in/sign-out | OWNER-VERIFIED manually; agent did not reproduce |
| Callback without code | PASS — 307 to login with error |
| Desktop 1440 | PASS — welcome/complete |
| Mobile 390 | PARTIAL — completion captured; welcome not captured |
| Dark theme | PARTIAL PASS — auth/onboarding desktop captured; mobile not captured |

Evidence:

- `docs/ui-redesign/onboarding-welcome-desktop-final.png`
- `docs/ui-redesign/onboarding-complete-desktop.png`
- `docs/ui-redesign/onboarding-complete-mobile.png`
- `docs/ui-redesign/onboarding-welcome-dark-final.png`
- `docs/ui-redesign/auth-register-dark-desktop-final.png`
- `docs/ui-redesign/onboarding-profile-desktop.png`

## 2. Bugs fixed

1. Registration did not navigate after `signUp` under `useActionState`.
2. Duplicate/retried registration falsely reported failure.
3. Invalid join-code error dropped `step=class`.
4. Refresh restarted at Welcome instead of saved onboarding stage.
5. Welcome decorative badge overlapped the headline.
6. Dark CTA text had insufficient contrast; fixed to dark text on lime.

## 3. Dark theme

Implemented a scoped `.auth-theme` theme in `src/app/globals.css`:

- dark canvas/surface/card tokens;
- dark inputs, borders, muted text;
- lime primary actions with dark labels;
- auth/onboarding roots marked `auth-theme`;
- no generic gray dark background;
- forest hero retained;
- focus rings preserved.

Files:

- `src/app/globals.css`
- auth/onboarding page roots

Remaining: dark mobile screenshot NOT VERIFIED.

## 4. Google authentication status

**Owner manually verified Google sign-in and Google sign-out.** This report does not claim the
agent reproduced that success.

Agent-verified:

- Google button and `/auth/continue?provider=google` pre-consent path.
- `/auth/callback` without code redirects safely to login with an error.
- No Apple authentication remains.

Not agent-verified: live Google OAuth, Google first-time registration, returning Google login.

## 5. Remaining NOT VERIFIED

- Empty-code browser submission.
- Back/forward and browser reopen.
- Session persistence across browser close.
- Existing student login/logout.
- First-time Google registration / returning Google login.
- Dark mobile onboarding.
- Full keyboard-only traversal.
- Apple removed; intentionally absent.

## 6. Stage 2 — Phase 8 progress

Reviewed:

- `docs/XP_SHOP_PHASE8_AUDIT.md`
- `docs/PHASE8_IMPLEMENTATION_PACKAGE.md`
- `docs/phase8/ECONOMY_CONTRACT_V1.md`
- `docs/phase8/PHASE8_OWNER_DECISIONS.md`
- `docs/phase8/PHASE8_IMPLEMENTATION_PLAN.md`

Current status:

- Revision 9 remains FINAL PROPOSED — NOT APPROVED.
- D1–D8 PENDING.
- GATE-0, GATE-1, GATE-2 NOT AUTHORIZED.
- No shop/wallet tables, RPCs or migrations.
- No XP formulas or balances changed.

Exact next pending task: **WP0 — owner decision recording and GATE-0 verification.**

Recommended approval order:

1. D1 — approve Revision 9 contract.
2. D2 — approve same-signature `submit_challenge` wrapper.
3. D3 — approve `assessment_submission_id` linkage.
4. D4 — approve old-core execute revocation.
5. D5 — supply exact UTC activation timestamp.
6. D6 — confirm permanent exclusions.
7. D7 — approve empty-catalog deferral (or catalog/prices).
8. D8 — confirm $0 new spending.
9. Separate GATE-1 authorization for local/staging implementation.

GATE-2 remains a later, separate production cutover approval.

### Technical preparation completed

- Reviewed schema, RLS, wrapper/core, idempotency, purchase locking and reconciliation.
- Confirmed package at `docs/PHASE8_IMPLEMENTATION_PACKAGE.md`.
- No implementation started.

## 7. Files changed

- `src/app/actions/auth.ts`
- `src/app/register/sign-up-form.tsx`
- `src/app/actions/learning.ts`
- `src/app/onboarding/page.tsx`
- `src/app/onboarding/onboarding-flow.tsx`
- `src/app/onboarding/complete/page.tsx`
- `src/app/login/page.tsx`
- `src/app/register/page.tsx`
- `src/app/auth/continue/page.tsx`
- `src/app/auth/authorize/page.tsx`
- `src/app/globals.css`
- `docs/ONBOARDING_AUTHENTICATION_QA.md`
- `docs/AUTH_QA_AND_PHASE8_PROGRESS.md`
- screenshots listed above
- `docs/PHASE8_IMPLEMENTATION_PACKAGE.md` (prepared; no DB changes)

## 8. Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS — 0 errors, 29 warnings |
| `npm run build` | PASS |
| XP rows / mismatch | 6 / 0 |
| Profiles | 4 |
| QA auth accounts remaining | 0 |

## 9. Database and security impact

- No migrations.
- No database objects changed.
- No XP, chapter, RLS or role changes.
- Teacher self-registration remains disabled.
- Student access requires classroom membership.
- No secrets exposed.
- QA accounts removed; teacher test password restored.
- No paid API calls.

## 10. Git

- Branch: `ui/brainly-v2`
- HEAD: `a75ada0`
- Working tree: **236 entries**
- Staged: **0**
- No commits, pushes, resets or stashes.

## 11. Exact next approval required

**Approve D1–D8 explicitly and authorize GATE-1** for non-production Phase 8 implementation.
D5 requires an exact UTC timestamp in ISO 8601 `Z` form. GATE-1 must be separately explicit.
GATE-2 remains later and separate.
