# NABTA — Onboarding & Authentication QA

**Date:** 2026-11-24
**Scope:** Registration, onboarding, login/logout, Google initiation, icons, responsive/theme QA.
**Result:** Core student registration and onboarding flow passes after fixes. Several edge tests remain NOT VERIFIED.

## Test environment

- Local Supabase at `http://127.0.0.1:54321`
- Local Next.js app at `http://localhost:3001`
- Disposable QA accounts; all removed after testing
- No paid API calls

## Test results

| Test | Result | Evidence |
|---|---|---|
| Open `/register` | PASS | Google + email form |
| Register new student with valid email | PASS | Reached `/onboarding` |
| Welcome screen | PASS | Desktop 1440 screenshot |
| Profile step | PASS | Name saved; `QA Bloom` persisted |
| Invalid classroom code | PASS | Error maintained class step; code input remained |
| Valid classroom join | PASS | Membership created, `join_code=93F616` |
| Completion screen | PASS | `/onboarding/complete` at desktop/mobile |
| Enter student dashboard | PASS | Reached `/student` |
| Duplicate join attempt | PASS | SQL repeated join → exactly 1 membership |
| Empty classroom code | NOT VERIFIED | Native `required`/`checkValidity` blocks submit; not browser-submitted |
| Expired/unavailable code | NOT VERIFIED | No expiry model exists |
| Refresh during onboarding | PARTIAL | Profile persisted; added resume-to-class logic but not retested |
| Back/forward navigation | NOT VERIFIED | Not executed |
| Close/reopen browser mid-flow | NOT VERIFIED | Not executed |
| Incomplete profile | NOT VERIFIED | Not executed |
| Existing student accessing `/onboarding` | NOT VERIFIED | Not browser-tested after fixes |
| Unauth `/student` | PASS | HTTP 307 → `/login` |
| Unauth `/onboarding` | PASS | HTTP 307 → `/login` |
| Existing teacher email login | PASS | Redirected `/teacher` |
| Existing student email login | NOT VERIFIED | Browser test ended early |
| Logout | NOT VERIFIED | Browser test ended early |
| Google button / pre-consent | PASS | `/auth/continue?provider=google` |
| Google live OAuth | OWNER-VERIFIED; agent NOT REPRODUCED | Owner manually completed sign-in and sign-out |
| `/auth/callback` without code | PASS | HTTP 307 → login with error |
| Desktop 1440 onboarding | PASS | `onboarding-welcome-desktop-final.png` |
| Mobile 390 completion | PASS | `onboarding-complete-mobile.png` |
| Mobile welcome screenshot | NOT VERIFIED | Screenshot capture failed |
| Dark theme | PARTIAL PASS — implemented for auth/onboarding; desktop verified | Agent captured dark login/onboarding; mobile dark not captured |
| Icon rendering | PASS at source/build; visual reviewed in screenshots |
| Google official SVG | PASS | Four-color official G in button |

## Bugs found and fixed

1. **Registration did not navigate after successful account creation**
   - `useActionState` + server `redirect()` did not reliably navigate.
   - Fixed by returning the server-resolved destination and using
     `window.location.assign` in `SignUpForm`.
   - File: `src/app/register/sign-up-form.tsx`, `src/app/actions/auth.ts`.

2. **Duplicate/retried registration showed a false failure**
   - Supabase could create the account on the first request, then return an error on a retry.
   - Added a credential-verifying `signInWithPassword` fallback for duplicate submissions.
   - File: `src/app/actions/auth.ts`.

3. **Invalid class code lost the classroom step**
   - Error redirect omitted `step=class`, sending the student back to Welcome.
   - Fixed both validation and join-error redirects.
   - File: `src/app/actions/learning.ts`.

4. **Refresh restarted onboarding from Welcome**
   - If a saved avatar exists, `/onboarding` now resumes at the classroom step.
   - File: `src/app/onboarding/page.tsx`.

5. **Decorative badge overlapped the Welcome headline**
   - Removed the floating “Small steps. Real growth.” badge.
   - File: `src/app/onboarding/onboarding-flow.tsx`.

## Visual QA

Desktop:
- Welcome layout, progress rail, typography and cards render cleanly.
- No headline overlap after badge removal.
- Profile, classroom and completion screens are coherent.
- `onboarding-welcome-desktop-final.png`
- `onboarding-complete-desktop.png`

Mobile:
- Completion screen fits at 390 CSS px; heading wraps cleanly.
- `onboarding-complete-mobile.png`
- Mobile Welcome capture failed → NOT VERIFIED.

Dark theme:
- App does not provide a dark theme; emulated dark mode remained light.
- Marked FAIL / NOT IMPLEMENTED, not a regression.

## Icon audit

Reviewed source and screenshots for:

`sun`, `sprout`, `seedling`, `flower`, `tree`, `water`, `growth`, `gift`, `school`.

- Same 24 px viewBox.
- 1.8 stroke weight.
- Round caps/joins.
- `currentColor`.
- No emoji used as primary icons.
- Google button uses official multicolor SVG.

No icon-specific defects fixed beyond the Welcome overlay.

## Google OAuth

Code path is correct:

```ts
signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/auth/callback` } })
```

`redirect_uri_mismatch` is a Google Cloud configuration issue. Register:

```text
https://syihlkyrppoxzajjuplu.supabase.co/auth/v1/callback
```

in Google Cloud. Add NABTA callbacks to Supabase:

```text
http://localhost:3000/auth/callback
https://<production-domain>/auth/callback
```

Local Supabase requires Google Cloud to have:

```text
http://127.0.0.1:54321/auth/v1/callback
```

Live Google OAuth: **NOT VERIFIED**.

## Security review

- Student role remains database-default.
- Teacher self-registration remains disabled.
- Student access still requires a valid classroom membership.
- Join codes validated by existing security-definer RPC.
- No RLS changes.
- No migrations.
- No XP changes.
- No secrets exposed.
- QA accounts deleted; teacher password restored.

## Remaining limitations

- Dark theme is not implemented.
- Empty-code native validation is not browser-tested.
- Back/forward, close/reopen, incomplete-profile and session-reopen cases are not tested.
- Google live OAuth and callback remain unverified.
- Mobile Welcome screenshot missing.
- Existing student login/logout not reverified in the final pass.
- Onboarding screenshots were captured with a local test account and are not production assets.

## Git

- Branch: `ui/brainly-v2`
- HEAD: `a75ada0`
- Working tree: **231 entries**
- Staged: **0**
- No commits, pushes, resets or stashes.
- No database migration, database object, XP, chapter, RLS or teacher-policy changes.

## Stage 1 follow-up (supersedes stale entries above)

- **Google sign-in and sign-out:** OWNER-VERIFIED manually. The engineering agent did not
  personally reproduce the live provider flow. Report as owner-verified, not agent-verified.
- **Dark theme:** now implemented for the onboarding and authentication surface with a scoped
  `.auth-theme` token override. Desktop dark login/register and onboarding were captured.
  Light CTA text was fixed after an initial contrast defect (lime button had light text).
- **Registration:** actual UI registration with `@example.com` succeeded and reached
  `/onboarding`.
- **Full student flow:** welcome → profile → classroom → completion → `/student` passed.
  Membership count was exactly one.
- **Invalid code:** retry remains on the classroom step with a clear error.
- **Duplicate join:** repeated SQL join produced one membership.
- **Empty code:** native required-field validation exists; not submitted in a browser test.
- **Refresh/back/forward/reopen/logout/existing-student login:** not all executed; see report.
- **Dark mobile screenshot:** NOT VERIFIED.