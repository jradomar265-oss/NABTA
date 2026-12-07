# Pricing and pilot proposal

**Status:** proposal for the owner. Nothing here changes a price, a Paddle setting or a commitment to a school.
**Written:** 2026-12-06. **Source of truth for prices:** `src/lib/plans.ts` and the six Paddle Sandbox prices (approved 2026-12-05).

## 1. Current prices (unchanged)

| | Core | Growth | Scale |
|---|---|---|---|
| Monthly (USD) | 99 | 229 | 499 |
| Annual (USD, ten months) | 990 | 2,290 | 4,990 |
| Approx. AED per month, at 3.6725 | 364 | 841 | 1,833 |
| Teachers | 10 | 30 | 60 |
| Open classes | 5 | 15 | 30 |
| Students per class | 20 | 25 | 30 |
| Most students the plan can hold | 100 | 375 | 900 |
| Monthly cost per student at full capacity (USD) | 0.99 | 0.61 | 0.55 |

The AED column is arithmetic for conversations only. Paddle bills in USD.

The last row assumes every class is full. A school with fewer students pays more per student.

## 2. What each plan includes, as built

The plan cards were corrected on 2026-12-06 so that every line matches working software:

- "Advanced analytics" (Growth) now has a page behind it: adoption and impact. It is enforced by the database through the `adoption_analytics` feature in migration 065. Migration 065 is tested locally and not yet applied to the cloud.
- "Priority support" and "Custom onboarding" (Scale) were removed. They were human services that nothing in the product delivers. In their place, Scale lists "Setup checklist that covers every Scale feature".
- "Help center and a setup checklist" was added to Core, so every plan has it.
- "Custom roles" stays marked "soon".

Full matrix: `docs/billing/CAPABILITY_MATRIX.md`.

## 3. What a school costs NABTA (known parts only)

- **AI:** `gpt-4.1-mini` at USD 0.40 per million input tokens and 1.60 per million output tokens.
  - One Axis run is capped at USD 0.25.
  - The study assistant is capped at 30 questions per student per day.
  - A global hard guard of USD 1.00 stops agent spending across all schools. It must be raised before real schools use Axis, and that is an owner decision.
- **Not known yet:** hosting (Vercel), database (Supabase) and email costs per school. NABTA has no measured usage from a real school, so no margin per plan is claimed here.

**Recommendation:** keep the prices as they are until a pilot gives real usage numbers. Then check whether the cost of Scale's AI use per class stays well under its price per class.

## 4. Founding Schools Program (proposal)

**Goal:** learn whether teachers keep using NABTA after the first week, using data the product already records.

**Length:** 4 weeks.

### What NABTA can actually provide
- The school account, set up by the NABTA team. Today this is the only way a school is created.
- Teacher accounts created by the school leader from the Teachers page.
- The help center (`/help`), the school setup checklist and the teacher checklist.
- The Growth or Scale plan for the pilot period. The owner decides the plan and any price.

### What the school provides
- 2 to 5 teachers and their classes.
- Students' school email addresses, imported from a CSV file.
- A named contact who reads the results with NABTA at the end.

### What is measured
All of it comes from the "Adoption and impact" section on the school's Analytics page.

| Week | Question | Where the answer comes from |
|---|---|---|
| 1 | Is every class set up and given a lesson? | School setup checklist, "Classes with lessons" |
| 2 | Are students studying? | Active students per class, week by week |
| 3 | Do teachers act on what Axis finds? | Interventions prepared and approved |
| 4 | Did the follow-ups get enough answers to compare? | Follow-ups measured, and how many are comparable |

**Not measured, so not reported:** sign-ins, time spent, whether students read recommendations, and any change in grades. A before-and-after comparison from four weeks is not evidence that NABTA caused a change, and no report from the pilot will say it is.

### Decisions only the owner can make
1. The price: free, discounted, or full.
2. How many schools.
3. Whether NABTA staff join a session at the school. The product does not include that service today.
4. Whether results may be quoted. Only with the school's written permission, and never with student data.

### Before a real pilot starts
- Apply migrations 065 to the cloud (needs approval).
- Raise the global AI guard from USD 1.00 to a budget the owner chooses.
- Write a privacy notice and a data agreement reviewed by a qualified lawyer. See `SECURITY_AND_PRIVACY.md`.
