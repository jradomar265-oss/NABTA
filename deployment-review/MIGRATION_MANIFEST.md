# NABTA — Migration Deployment Candidate Manifest

**Status:** REVIEW-ONLY. Not approved for production.
**Source of truth:** `supabase/migrations/202611010001…202611010039`.
**Candidate artifacts:** `deployment-review/ALL_MIGRATIONS.candidate.sql`, `deployment-review/PENDING_MIGRATIONS.candidate.sql`, `deployment-review/PRECHECKS.candidate.sql`, `deployment-review/SECURITY_REVIEW.md`.

## 1. Source inventory

All 39 expected source files exist. Each is non-empty. No migration version is duplicated.

| # | Migration | Lines |
|---:|---|---:|| 1 | `202611010001_profiles.sql` | 67 |
| 2 | `202611010002_stage3_learning_core.sql` | 173 |
| 3 | `202611010003_lesson_study_progress.sql` | 65 |
| 4 | `202611010004_stage4_ai_lesson_understanding.sql` | 87 |
| 5 | `202611010005_stage5_challenges.sql` | 172 |
| 6 | `202611010006_stage6_study_quests.sql` | 295 |
| 7 | `202611010007_stage7_learning_analysis.sql` | 55 |
| 8 | `202611010008_stage8_companion.sql` | 62 |
| 9 | `202611010009_stage8_interventions.sql` | 59 |
| 10 | `202611010010_stage9_comparability.sql` | 28 |
| 11 | `202611010011_fix_student_lessons_policy.sql` | 32 |
| 12 | `202611010012_education_context.sql` | 37 |
| 13 | `202611010013_fix_correlated_policies.sql` | 89 |
| 14 | `202611010014_answer_keys_least_privilege.sql` | 27 |
| 15 | `202611010015_world_foundation.sql` | 80 |
| 16 | `202611010016_competitions_leaderboard.sql` | 1150 |
| 17 | `202611010017_class_students.sql` | 63 |
| 18 | `202611010018_competition_winner_repair.sql` | 282 |
| 19 | `202611010019_lesson_contexts.sql` | 385 |
| 20 | `202611010020_lesson_context_provenance.sql` | 422 |
| 21 | `202611010021_phase5_intervention_intelligence.sql` | 472 |
| 22 | `202611010022_phase5_question_editing.sql` | 216 |
| 23 | `202611010023_phase5_persisted_evaluation.sql` | 105 |
| 24 | `202611010024_phase6_learning_recommendations.sql` | 495 |
| 25 | `202611010025_phase6_server_authorization.sql` | 263 |
| 26 | `202611010026_phase6_token_framing_fix.sql` | 85 |
| 27 | `202611010027_phase6_student_improvement_projection.sql` | 48 |
| 28 | `202611010028_phase6_scoped_refresh.sql` | 172 |
| 29 | `202611010029_phase7_xp_settlement.sql` | 595 |
| 30 | `202611010030_phase7_reversal_integrity.sql` | 60 |
| 31 | `202611010031_chapters.sql` | 100 |
| 32 | `202611010032_chapter_lesson_uniqueness.sql` | 65 |
| 33 | `202611010033_phase8_economy_schema.sql` | 664 |
| 34 | `202611010034_phase8_economy_auth_grant.sql` | 3 |
| 35 | `202611010035_phase8_economy_actor.sql` | 175 |
| 36 | `202611010036_phase8_economy_internal_reads.sql` | 12 |
| 37 | `202611010037_phase8_economy_lock_fix.sql` | 173 |
| 38 | `202611010038_phase8_staged_submission.sql` | 221 |
| 39 | `202611010039_phase8_classroom_ownership_lock.sql` | 48 |

## 2. Execution phases

| Phase | Migrations | Purpose |
|---|---|---|
| 1 | 001–015 | Core learning foundation, world, policies |
| 2 | 016–020 | Competitions, class-student read RPC, lesson contexts, provenance |
| 3 | 021–028 | Intervention evaluation, recommendations, server authorization |
| 4 | 029–032 | XP settlement/reversal integrity, chapters |
| 5 | 033–039 | Economy schema, actor helper, policies, staged submission, locks |

Migrations must be applied in filename order. The phase table is for review and
dependency grouping only; it is not a license to skip intermediate files.

## 3. Critical dependency chain

```text
001 → 002 → 003/004/005/006
006 → 007/008/009/010
009 → 016 → 017/018
004/019 → 020
009 → 021 → 022/023 → 027
024 → 025 → 026 → 028
016/006 → 029 → 030
002 → 031 → 032
006 → 033 → 034/035/036/037 → 038/039
```

Important:

- 020 requires lesson_contexts and Vault-secret provisioning; migration does not create the secret.
- 021 creates `intervention_evaluations`; 023 and 027 require it.
- 025/026/028 replace the recommendation refresh RPC; 024 alone leaves an insecure/incompatible RPC.
- 029 depends on competition awards from 016 and XP ledger from 006.
- 033 depends on the core XP/submission/profile/classroom schema.
- 038 depends on `submit_challenge` from 006 and the Phase 8 event/link columns from 033.
- 039 depends on 033/037 `set_classroom_shop_enabled`.

## 4. Intended meaning of the candidate PENDING bundle

`PENDING_MIGRATIONS.candidate.sql` contains **016–039 only**.

It is intended for a project that has been read-only verified as having **001–015 fully applied and matching the source**. It is **not** a generic “run this if unsure” file.

It is **not safe to re-run**. It contains non-idempotent DDL and `DROP FUNCTION` operations.

## 5. Non-idempotent / unsafe-to-rerun migrations

- 001–009: base `CREATE TABLE`/policy/trigger creation.
- 016: competition tables, triggers, indexes and functions.
- 017/018: RPC creation/replacement with dependencies on 016.
- 019/020: lesson-context tables/triggers/policies and provenance receipts.
- 021: assessment/intervention alterations and evaluation table; some constraints are not `IF NOT EXISTS`.
- 024: recommendation tables/indexes/triggers/policies are plain `CREATE`.
- 025: `DROP FUNCTION IF EXISTS` then `CREATE TABLE` authorization ledger.
- 028: plain `DROP FUNCTION` then final three-argument RPC.
- 029: XP constraints and settlement function replacement.
- 030: trigger creation.
- 031: chapter tables/policies.
- 032: constraint alteration and RPC replacement.
- 033: role creation, ownership changes, plain table creation, trigger/policy creation.
- 034: grant assumption tied to 033 role.
- 035/037/039: function replacement; rerun may be safe only after prerequisites, but the overall bundle is not.
- 038: function replacement; no public cutover.

## 6. Consolidated artifact diagnosis

- Existing `ALL_MIGRATIONS.sql` is stale: it ends at 015.
- Existing `PENDING_MIGRATIONS.sql` is stale: it contains only 010–015.
- The builder (`scripts/db/build-migration-files.mjs`) hard-codes:
  - applied: 0001–0009
  - idempotent: 0010–0015
- All 0016–0039 files are therefore omitted from the old pending artifact, and all
  files after 015 were absent when the old ALL artifact was generated.
- Migration 021 is untracked along with 019–039; it has no dedicated Git history.
  This is a repository tracking issue, not evidence of the SQL being incomplete.

## 7. Deployment preconditions

1. Read-only production catalog inventory.
2. Exact last fully applied migration and all partial objects.
3. Backup/snapshot.
4. Staging rehearsal in filename order.
5. Vault secret provisioning for 020 and 025/028, separately approved.
6. PostgREST schema-cache reload only after successful schema application and separate approval.
7. No economy activation or Wallet XP funding as part of migration application.

## 8. Review verdict

**NO-GO for production.** The candidate artifacts are complete for review, but production readiness is not established.
