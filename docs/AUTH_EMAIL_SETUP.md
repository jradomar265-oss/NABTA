# Authentication email: production setup

Date: 7 Dec 2026. Applies to the NABTA production project behind `https://nabta.fun`.
Nothing in this file has been applied to any cloud service. Each step is done by the project owner in their own dashboards.
No secret value appears here; put secrets only in the dashboards named.

## 1. How the flows work (code in this repository)

| Flow | Entry | Server code | Email link |
|---|---|---|---|
| School creates a teacher | `/school/teachers` form | `createSchoolTeacherAccount` in `src/app/actions/school-accounts.ts` | Supabase "Invite user" template |
| School re-sends an invitation | "Send the invitation again" on a pending teacher | `resendTeacherInvitation` (same file) | "Invite user" template |
| Forgot password | `/forgot-password` | `requestPasswordReset` in `src/app/actions/email-link.ts` | "Reset password" template |
| Any email link | `/auth/confirm?token_hash=…&type=…` (GET, never uses the token) → `/auth/link` page → Continue (POST) | `confirmEmailLink` | – |
| Choose a password | `/auth/set-password` (`?mode=recovery` for resets) | `setPassword` in `src/app/actions/password.ts` | – |

Account safety rules (see `src/lib/auth/invite-state.ts`):
- `inviteUserByEmail` returns an EXISTING unconfirmed user instead of failing (Supabase `invite.go`). NABTA treats a returned user as new only when `invited_at` and `created_at` are within 1.5 s of each other (both stamped by Supabase in the same request). An existing account is never promoted, never added to a school, never deleted.
- Rollback deletes an Auth user only after re-reading it: created by this invite, never activated, and not a member of the school.
- Resend: caller must be Owner or Admin of the school; the person must be a current member of that school (an Admin account only by the Owner); the account must not be activated; at least 60 s since the last invitation (Supabase has no per-user limit on invites). Each new invitation replaces the previous link.

## 2. Supabase dashboard (production project)

Authentication → URL Configuration
- Site URL: `https://nabta.fun`
- Redirect URLs: `https://nabta.fun/**`, `https://www.nabta.fun/**`. Add `http://localhost:3000/**` only on a development project, never on production.

Authentication → Sign In / Providers → Email
- Confirm email: ON (do not turn it off).
- Secure email change: ON.
- Email OTP expiration: 3600 seconds (the templates say "one hour").
- Minimum password length: 8 (the app already requires 8).

Authentication → Emails → SMTP Settings (after the provider in section 4 is ready)
- Enable custom SMTP: ON
- Sender email: `no-reply@nabta.fun`. Sender name: `NABTA`
- Host `smtp.resend.com`, port `465`, username `resend`, password: the Resend API key (paste it only here).

Authentication → Emails → Templates. Paste the file content and the subject:

| Template | File | Subject |
|---|---|---|
| Invite user | `supabase/templates/invite.html` | `دعوة إلى NABTA \| Your NABTA invitation` |
| Reset password | `supabase/templates/recovery.html` | `إعادة تعيين كلمة المرور في NABTA \| Reset your NABTA password` |
| Confirm signup | `supabase/templates/confirmation.html` | `تأكيد بريدك في NABTA \| Confirm your NABTA email` |
| Change email address | `supabase/templates/email_change.html` | `تأكيد تغيير البريد في NABTA \| Confirm your new NABTA email` |
| Password changed (security notification) | `supabase/templates/password_changed_notification.html` | `تغيّرت كلمة مرورك في NABTA \| Your NABTA password was changed` |

Every link template points to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…`, so the Site URL above must be exact.

Authentication → Rate Limits
- Rate limit for sending emails: default 30 per hour after custom SMTP. Raise to what the provider plan allows (Resend Free: 100 per day, so about 30 to 50 per hour is the useful ceiling).
- Token verifications: default 30 per 5 minutes per IP. The Continue button verifies from the NABTA server, so every user shares the server's IP. Raise this before a school onboards many teachers at once.

Database: apply migration `supabase/migrations/202611010070_teacher_invitation_audit.sql` (additive: one function). Without it the app still works; resend events are then missing from the school audit log and the server logs `audit_unavailable`.

## 3. Vercel (project settings → Environment Variables, Production)

| Name | Value | Note |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://nabta.fun` | Inlined at build time: set it, then redeploy. Without it a production build refuses to mail a link to a local address. |
| `SUPABASE_ENV` | `cloud` | Existing |
| `CLOUD_SUPABASE_URL`, `CLOUD_SUPABASE_ANON_KEY`, `CLOUD_SUPABASE_SERVICE_ROLE_KEY` | from Supabase → Project Settings → API | Existing names. The service-role key is server-only; never prefix it with `NEXT_PUBLIC_`. |

`NABTA_ALLOW_LOCAL_LINKS` must NOT be set on Vercel (it exists only for the local demo server).

Domains: add `nabta.fun` and `www.nabta.fun` to the Vercel project; Vercel shows the DNS records to create and issues HTTPS automatically.

## 4. Email provider (Resend) and DNS at GoDaddy

1. Create a Resend account (the owner, not NABTA code). Add the domain `nabta.fun`. Region: the default is fine.
2. Resend shows the exact records. Create them in GoDaddy → DNS exactly as shown; the DKIM value is unique to the account and must be copied, not typed:
   - MX on `send` → `feedback-smtp.<region>.amazonses.com`, priority 10
   - TXT on `send` → `v=spf1 include:amazonses.com ~all`
   - TXT on `resend._domainkey` → `p=…` (copy from Resend)
3. Add DMARC yourself (Resend recommends it): TXT on `_dmarc` → `v=DMARC1; p=none; rua=mailto:<an inbox you read>`. Move to `p=quarantine` after two clean weeks of reports.
4. Do not create a catch-all mailbox on `nabta.fun`.
5. Wait for "Verified" in Resend, create an API key with "Sending access" only, paste it into Supabase SMTP (section 2).

## 5. First real test (owner, after sections 2 to 4)

1. In the school portal, create a teacher with an address you own. The email arrives; links start with `https://nabta.fun/auth/confirm`.
2. Open it: the Continue page shows. Press Continue, choose a password, the teacher workspace opens.
3. In the school list the teacher shows "Activated". Create a second test teacher, leave it, wait one minute, press "Send the invitation again": a new email arrives and the first link shows "This link no longer works".
4. Sign out, use "Forgot password?" with the first address: an email arrives; the link resets the password. Try an address with no account: the page shows the same message and no email is sent.
5. Check the headers of a received email: `spf=pass`, `dkim=pass`, `dmarc=pass`.

## 6. Local tests (no cloud)

```
node --experimental-strip-types scripts/auth/check_invite_state.mjs     # 17 unit checks
node scripts/verify/isolation.mjs                                        # database isolation, includes migration 070
DEMO_LOG=<demo server output file> node scripts/verify/accounts.mjs      # 53 end-to-end checks
node scripts/verify/portal.mjs                                           # 19 school portal checks (fresh server)
```
The GoTrue stand-in in `scripts/verify/fakebase.mjs` follows Supabase's behaviour for invites (an unconfirmed address is re-invited and the same user returned), single-use expiring links, and `/recover` answering every address the same way. It is a stand-in: section 5 is still needed.
