# NABTA — Apple Authentication Removal Report

**Date:** 2026-11-24
**Scope:** Remove Apple authentication while preserving Google, email/password, OAuth Server, onboarding and role protections.

## Result

Apple authentication is removed from the NABTA application code.

NABTA now presents:

- Continue with Google.
- Email/password sign-in.
- Create an account.

Email/password registration and Google OAuth remain.

## Files changed

- `src/app/actions/auth.ts` — Google-only provider enum.
- `src/app/auth/continue/page.tsx` — Google-only pre-consent screen.
- `src/components/auth/oauth-buttons.tsx` — Google-only OAuth button; Apple button and icon removed.
- `docs/AUTHENTICATION_REGISTRATION_IMPLEMENTATION.md` — Apple removed from architecture, setup, tests and limitations.
- `docs/APPLE_AUTH_REMOVAL_REPORT.md` — this report.

## Apple-specific functionality removed

- “Continue with Apple” button.
- Apple provider icon/branding.
- Apple provider option in the OAuth action.
- Apple branch in the provider pre-consent page.
- Apple provider explanatory copy.
- Apple Developer setup instructions from the active authentication guide.
- Apple-specific test status entries.

## Google functionality preserved

- `signInWithOAuth({ provider: "google" })` remains in `src/app/actions/auth.ts`.
- `/auth/continue?provider=google` remains the pre-consent screen.
- `/auth/callback` remains generic and exchanges the OAuth code.
- Session persistence and post-auth routing are unchanged.
- Email/password sign-in and registration are unchanged.
- Student onboarding and classroom join-code gate are unchanged.
- Teacher self-registration remains disabled; teacher accounts remain admin-provisioned.
- `/auth/authorize` remains the Supabase OAuth Server consent screen and was not removed.

## Supabase configuration

Apple authentication must remain **disabled** in Supabase Auth → Providers.

If Apple was never configured, no Supabase dashboard change is required. Do not delete the
project, modify Google settings, change users/identities, database roles or RLS.

## Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS — 0 errors, 29 warnings |
| `npm run build` | PASS |
| `/register` render | PASS — Google present, Apple absent, account form present |
| `/login` render | PASS — Google present, Apple absent |
| Google button calls `signInWithOAuth` | Code verified; live provider **NOT VERIFIED** |
| Apple button removed | PASS — source and rendered pages |
| Existing email sign-in | Previously verified; not rerun in this removal pass |
| Google live OAuth | **NOT VERIFIED** — credentials/social provider not configured |
| Student join-code gate | Unchanged, not rerun |
| Teacher self-registration disabled | Unchanged |

## Remaining Apple references

- `-apple-system` appears in CSS font stacks and design previews. This is a system font name,
  not Apple authentication, and was intentionally preserved.
- No Apple authentication UI, provider logic, env var or callback reference remains in
  `src/`.

## Data confirmation

- No database migration created or applied.
- No database objects changed.
- No user accounts or identities changed.
- No XP records, balances, chapters, assignments or progress changed.
- No credentials or secrets printed.
- No paid API requests.
- No commit or push.
