# What each plan can do

**Checked:** 2026-12-05. Every "Yes" and "No" in the first two tables is enforced by the
database (`school_plan_catalog`, migrations 054 and 055) and tested by
`scripts/verify/entitlements.mjs` (50 of 50). The same values were read from the real
Supabase project with `scripts/verify/cloud-readonly.sql`.

## Limits

| | Core | Growth | Scale | Where it is enforced |
|---|---|---|---|---|
| Teachers in the school | 10 | 30 | 60 | trigger on memberships and classes |
| Open classes | 5 | 15 | 30 | trigger on classes |
| Students in one class | 20 | 25 | 30 | trigger on enrollments |
| Teachers in one class (lead included) | 8 | 8 | 10 | `add_class_teacher` |
| Monthly / annual price (USD) | 99 / 990 | 229 / 2,290 | 499 / 4,990 | `src/lib/plans.ts`; the Paddle prices must match |

An owner or admin never counts as a teacher place unless they teach a class.

## Features

| Feature | Core | Growth | Scale | Enforced in |
|---|---|---|---|---|
| Lessons, assignments, challenges, student progress | Yes | Yes | Yes | not limited |
| AI lesson understanding and challenge drafts | Yes | Yes | Yes | not limited |
| Class learning analysis (`advanced_ai`) | No | Yes | Yes | trigger on `learning_analyses` |
| Learning recommendations for students | No | Yes | Yes | trigger on `learning_recommendations` (skipped quietly) |
| Interventions / practice (`interventions`) | No | Yes | Yes | trigger on `interventions` |
| Owner and admin compare all classes (`cross_class_reports`) | No | Yes | Yes | `school_class_analytics` |
| A teacher sees analytics for their own classes | Yes | Yes | Yes | `school_class_analytics` |
| School Intelligence, week by week (`school_intelligence`) | No | No | Yes | `school_intelligence` |
| Adoption and impact, class trend (`adoption_analytics`, migration 065, local only) | No | Yes | Yes | `school_adoption`, `school_class_trend` |
| Help center and setup checklists | Yes | Yes | Yes | not limited; the Scale checklist adds 4 steps |
| NABTA Axis Core: the agent reads results and names the weak point | Yes | Yes | Yes | `classroom_axis_level` |
| NABTA Axis Expanded: prepares practice, teacher approves, compares | No | Yes | Yes | `classroom_axis_level` + agent tools removed on Core |
| NABTA Axis Advanced: every class in one view | No | No | Yes | `school_axis` |

**Expired or canceled plan:** every feature above that a plan grants is off, nothing new can
be added (teacher, class, student), and members keep reading what exists.

**Classes outside a school** (a teacher working alone) keep every feature, as before Phase 11.

## Promised on the pricing page, not built

| Item | Plan | State |
|---|---|---|
| Custom roles | Scale | Marked "soon" on the page. Only owner, admin, teacher, student exist. |
| ~~Priority support, custom onboarding~~ | Scale | Removed from the plan cards on 2026-12-06 (owner's decision): they were services, not software. Replaced by the Scale setup checklist. |
| Email notifications | all | Invitations are in-app; account emails depend on the project's SMTP. |

## Billing (Paddle Sandbox)

| Part | State |
|---|---|
| Checkout | PASS in Paddle Sandbox, 2026-12-05: test card, Scale annual; the signed webhook set the school plan in about 2 seconds |
| Plan change, cancel, keep, customer portal, invoices | Built; not yet run against Paddle |
| Six Sandbox prices equal the approved USD prices | PASS (`scripts/verify/check-paddle-prices.ts`, read-only) |
| Webhook: signature, replay, order, school matching, 7-day grace | Built; 30 of 30 local tests |
| Who may pay | Owner only, checked on the server |
| Live payments | Refused by code: needs `PADDLE_ENV=sandbox`, a `pdl_sdbx_` key and a `test_` token |
| Currency | USD (approved 2026-12-05). Paddle does not bill in AED. |
