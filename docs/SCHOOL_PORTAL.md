# School portal

The school is the paying customer, so it has its own workspace at `/school`, separate from the teacher workspace at `/teacher`.

## Who sees what

| Person | `/school` | Notes |
|---|---|---|
| School Owner | Every page | Lands here after signing in. Can create Admin accounts. |
| School Admin | Every page | Lands here after signing in. Can create Teacher accounts. |
| Teacher who is a school member | Overview, Teachers (own row), Classes, Students, Assignments, Reports | Lands in `/teacher`. Management pages show "for school owners and admins". |
| Student, or a teacher with no school | No school data | Students are sent to `/student`. |

The layout only chooses the navigation. Every page still checks the school role on the server, and every read and write is checked again in the database (RLS and `security definer` functions from migrations 044–055). No database migration was added for the portal.

Old links under `/teacher/school/...` redirect to the same page under `/school/...`.

## Creating a teacher account

On **Teachers → Create a teacher account**, an Owner or Admin enters the name, the work email, the role and, optionally, the classes. The action is `createSchoolTeacherAccount` in `src/app/actions/school-accounts.ts`:

1. Checks that the caller is an Owner or Admin, that only an Owner creates an Admin, and that the plan is active and has a free teacher place.
2. Creates the account with Supabase `auth.admin.inviteUserByEmail` (service role, server only). Supabase emails the teacher.
3. Sets that new account, and only that one, to the `teacher` profile role.
4. Creates the school membership with the caller's own session, so the database re-checks the role and the plan limit and writes the audit event.
5. Assigns the chosen classes.

If step 3 or 4 fails, the account from step 2 is deleted, so nothing half-made remains. If the address already has an account, no account is changed. The existing school invitation is created instead, and that person accepts it from their own account.

The teacher chooses their own password at `/auth/set-password`. The school never sees it.

## Configuration you must do in Supabase (cloud)

These steps are done in the Supabase dashboard; the code cannot do them.

1. **Authentication → URL Configuration**: set **Site URL** to the site address, and add `https://<site>/auth/set-password` and `https://<site>/auth/confirm` to **Redirect URLs**.
2. **Authentication → Emails → SMTP Settings**: connect a real mail sender. The built-in Supabase sender only delivers to members of the Supabase project team and is rate limited, so invitations to real teachers need custom SMTP.
3. **Authentication → Emails → Templates → Invite user** (recommended): make the button link
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`.
   The link is then verified on the server. Without this change the default link also works, through the page reading the session from the address fragment, but the server-side link is the safer option.

The environment variable the server needs is the existing service-role key: `LOCAL_SUPABASE_SERVICE_ROLE_KEY` or `CLOUD_SUPABASE_SERVICE_ROLE_KEY`, depending on `SUPABASE_ENV`. Set `NEXT_PUBLIC_SITE_URL` so the links use the public address.

Locally, `supabase/config.toml` already points the invite email at `supabase/templates/invite.html`, and the local mail catcher shows the email.

## Not done yet

- Payment. The subscription page still records plans set by the NABTA operator; Paddle (Sandbox only) is the next step.
- Bulk account creation from a file. Today accounts are created one at a time; existing accounts can still be invited in bulk by email.
