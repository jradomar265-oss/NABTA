# NABTA — Authentication & Registration Implementation

**Status:** Google + email/password implemented locally; Apple removed and disabled.
**Date:** 2026-11-24
**Phase 8:** Not touched.

## 1. Architecture

### Authentication modes

- Existing email/password sign-in.
- New email/password registration.
- Google OAuth.
- Supabase SSR cookie sessions.

### Post-auth routing

`src/lib/auth/post-auth.ts` is the single landing resolver:

- Teacher profile → `/teacher`.
- Student with completed onboarding and at least one classroom membership → `/student`.
- Every other authenticated student → `/onboarding`.

Role is read from `public.profiles`, never from OAuth metadata or client input.

## 2. Student access control

New auth users receive a profile through the existing `handle_new_user()` trigger with
`role='student'` and `onboarding_completed=false`.

Students cannot reach `/student` until they:

1. choose a display name and learner marker;
2. enter a valid six-character classroom join code.

The onboarding action calls the existing security-definer RPC
`join_classroom_by_code()`; the classroom membership is created server-side.

`src/app/student/layout.tsx` now redirects unonboarded or classless students to
`/onboarding`, so protected student pages cannot be opened directly.

A failed/invalid code leaves the student on onboarding; no protected dashboard is exposed.

## 3. Teacher access control

Teacher self-registration is deliberately disabled.

- The registration form has no role selector.
- Public sign-up always produces the database-default `student` role.
- OAuth cannot assign a teacher role.
- Teacher accounts remain administrator-provisioned.
- An existing teacher signs in normally and lands on `/teacher`.
- Teacher onboarding remains in the existing teacher workspace (class creation, lessons,
  assignments); it does not require a new migration.

No client can promote itself to teacher; `profiles.role` is not in the authenticated
column-level update grants.

## 4. OAuth implementation

Files:

- `src/app/auth/authorize/page.tsx` — Supabase OAuth Server consent screen
- `src/app/auth/continue/page.tsx` — NABTA Google pre-consent screen
- `src/app/actions/oauth-server.ts`
- `src/app/actions/auth.ts`
- `src/app/auth/callback/route.ts`
- `src/components/auth/oauth-buttons.tsx`
- `src/app/login/page.tsx`
- `src/app/register/page.tsx`

### `Authorization Path` for Supabase OAuth Server

`/auth/authorize` implements the consent screen Supabase OAuth Server requires for
third-party applications.

- Reads `authorization_id` from the query string.
- Requires an authenticated NABTA user.
- Calls `supabase.auth.oauth.getAuthorizationDetails(authorization_id)`.
- If the user already consented, redirects to the returned `redirect_url`.
- Otherwise displays the client name, requested scopes and redirect URI.
- “Allow access” calls `approveAuthorization(..., {skipBrowserRedirect:true})` and redirects
  to the resulting client redirect URL.
- “Deny” calls `denyAuthorization(...)` and returns the OAuth error redirect.
- No client-provided client name, scope or redirect URI is trusted; all details come from
  Supabase.

### NABTA provider login pre-consent

OAuth buttons now open **`/auth/continue?provider=google`**, an in-app explanation screen
before NABTA starts a Google login.

This is separate from the Supabase OAuth Server `/auth/authorize` consent screen and is not
a replacement for Google’s own provider-hosted consent.

Apple authentication is intentionally removed from NABTA. The Apple provider must remain
disabled in Supabase. No Apple client IDs, secret keys or callback configuration are required.

Profile creation uses the auth user UUID. No code merges accounts by email; existing and new
identities remain separate unless Supabase itself links them, which must be controlled in
provider settings.

## 5. Email/password registration

- `signUp` validates display name, email, and an 8–72 character password.
- Email confirmation redirects through `/auth/callback`.
- If confirmation is required, the user sees a clear “check your email” message.
- The database trigger creates one profile with the student role.
- Duplicate auth user/profile creation remains protected by the auth UUID primary key.

## 6. RLS and security

- Existing RLS is unchanged.
- Profile role is never accepted from the registration form.
- Student access requires an existing classroom membership.
- Join codes are checked by the existing database RPC, not by client-side lookup.
- Protected student layout redirects before rendering.
- No service-role key is used in browser code.
- No secrets are exposed in the UI or error messages.
- The only profile fields writable by authenticated users remain `display_name`,
  `avatar_key`, and `onboarding_completed`.
- Teacher role changes require database-owner/admin action.

## 7. External setup required

No provider credentials are available in this repository; OAuth was not live-tested.

### Supabase OAuth Auth

1. Enable **Google** in Supabase Auth → Providers.
2. Keep **Apple disabled**; NABTA has no Apple authentication path.
3. Set the Site URL to the deployed app URL.
4. Add `https://<app>/auth/callback` to allowed redirect URLs.
5. Confirm email behavior for email/password registration.
6. Decide whether Supabase automatic identity linking by matching email is allowed. NABTA
   code does not merge users itself; disable automatic linking if the policy requires
   separate identities.

### Supabase OAuth Server

To act as an identity provider for third-party applications:

1. Enable **OAuth Server** in Supabase Auth settings.
2. Set **Site URL** to the exact NABTA origin, for example `http://localhost:3000` for local
   development or the production HTTPS origin.
3. Set **Authorization Path** to `/auth/authorize`.
4. Ensure the deployed application implements `/auth/authorize` (this repository does).
5. Add the third-party application’s redirect URIs to its registered OAuth client.
6. Keep dynamic OAuth app registration disabled unless programmatic registration is an
   explicit requirement.

The OAuth Server endpoints shown by Supabase are provider-owned:

- `https://<project-ref>.supabase.co/auth/v1/oauth/authorize`
- `https://<project-ref>.supabase.co/auth/v1/oauth/token`
- `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`
- `https://<project-ref>.supabase.co/auth/v1/.well-known/openid-configuration`

NABTA does not implement or replace those endpoints; it implements only the user-facing
consent page they redirect to.

### Google Cloud

1. Create an OAuth 2.0 Web Client.
2. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Put the client ID/secret into Supabase’s Google provider settings.

### Apple Developer

Not required. Apple authentication is disabled in NABTA. Do not configure an Apple Services
ID, secret, or callback for this application.

### Application environment

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- Optional `NEXT_PUBLIC_SITE_URL` for a stable OAuth origin behind proxies.

Never put provider secrets in `NEXT_PUBLIC_*` variables.

## 8. Tests

Executed:

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS — 0 errors, 29 warnings |
| `npm run build` | PASS |
| `/register` page render | PASS — Google + email only |
| OAuth live callback | **NOT VERIFIED** — no Google credentials |
| Google account creation | **NOT VERIFIED** |
| Email confirmation flow | **NOT VERIFIED** — no live email config |

Not tested: actual Google callback or provider consent; email confirmation delivery.

## 9. Security decisions

1. **Public sign-up creates students only.** Teacher role is administrator-provisioned.
2. **Student access requires classroom membership**, not merely OAuth login.
3. **Role is database-derived**, never client-selected.
4. **No email-based account merging** in application code.
5. **No open redirects** in callback.
6. **No protected dashboard rendering before onboarding/membership checks.**
7. **No auth migration required**; existing trigger and membership RPC are reused.

## 10. Remaining limitations

- Google credentials are absent; live Google OAuth is unverified.
- Apple authentication is intentionally removed and must remain disabled in Supabase.
- Teacher invitation/approval UI does not exist; teacher provisioning remains an admin/database
  operation. This is a deliberate safety decision.
- Email confirmation depends on Supabase Auth settings and a working mail provider.
- No automated auth unit tests exist yet; only build-level and manual page checks.
- OAuth provider error messages are generic by design.

## 11. Files changed

- `src/app/actions/auth.ts`
- `src/app/actions/oauth-server.ts`
- `src/app/auth/authorize/page.tsx`
- `src/app/auth/continue/page.tsx`
- `src/app/auth/callback/route.ts`
- `src/components/auth/oauth-buttons.tsx`
- `src/app/login/page.tsx`
- `src/app/register/page.tsx`
- `src/app/register/sign-up-form.tsx`
- `src/app/onboarding/page.tsx`
- `src/lib/auth/post-auth.ts`
- `src/app/actions/learning.ts`
- `src/app/student/layout.tsx`
- `docs/AUTHENTICATION_REGISTRATION_IMPLEMENTATION.md`

No database migration or XP change was made.

## 12. Final security position

The registration architecture is safe with respect to self-service teacher escalation and
unrestricted student access. A new OAuth user is a student at the database level and cannot
reach student content until an authorized classroom join succeeds. Teacher accounts remain
provisioned by an administrator.

**Google OAuth and email/password are implemented in code but Google is not
production-verified; do not claim Google production readiness until credentials and a real
callback are tested. Apple authentication is removed.**
