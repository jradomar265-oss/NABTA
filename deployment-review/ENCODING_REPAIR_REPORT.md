# Encoding Repair Report

> **Historical note:** this report covers the first byte-preserving repair. The
> candidate framing was subsequently hardened. See `VERIFIER_HARDENING_REPORT.md`
> for the current bundle sizes, hashes, strict framing and negative tests.

## A. Root Cause

The previous candidate bundles were generated through PowerShell text reading/writing. The generation
step decoded source bytes and re-encoded them, corrupting non-ASCII characters.

Direct byte evidence from migration 006:

- Source em dash `—` is UTF-8 bytes `e2 80 94`.
- Previous candidate contained `â€”` at the corresponding point.
- The repaired bundles preserve the source bytes.

This was a text-encoding fault in the previous generation step, not an original source change.

## B. Files Changed

Created or regenerated inside `deployment-review/`:

- `ALL_MIGRATIONS.candidate.sql`
- `PENDING_MIGRATIONS.candidate.sql`
- `generate-candidate-bundles.mjs`
- `verify-candidate-bundles.mjs`
- `ENCODING_REPAIR_REPORT.md`

No original migration, `supabase/ALL_MIGRATIONS.sql`, or `supabase/PENDING_MIGRATIONS.sql` was modified.

## C. Migration Verification

| # | Migration | Source bytes | ALL bytes | ALL | PENDING | PENDING bytes | PENDING |
|---:|---|---:|---:|---|---:|---:|---|
| 1 | `202611010001_profiles.sql` | 1957 | 1957 | MATCH | NO | — | — |
| 2 | `202611010002_stage3_learning_core.sql` | 6559 | 6559 | MATCH | NO | — | — |
| 3 | `202611010003_lesson_study_progress.sql` | 2377 | 2377 | MATCH | NO | — | — |
| 4 | `202611010004_stage4_ai_lesson_understanding.sql` | 3979 | 3979 | MATCH | NO | — | — |
| 5 | `202611010005_stage5_challenges.sql` | 6806 | 6806 | MATCH | NO | — | — |
| 6 | `202611010006_stage6_study_quests.sql` | 10989 | 10989 | MATCH | NO | — | — |
| 7 | `202611010007_stage7_learning_analysis.sql` | 2598 | 2598 | MATCH | NO | — | — |
| 8 | `202611010008_stage8_companion.sql` | 2899 | 2899 | MATCH | NO | — | — |
| 9 | `202611010009_stage8_interventions.sql` | 3050 | 3050 | MATCH | NO | — | — |
| 10 | `202611010010_stage9_comparability.sql` | 1332 | 1332 | MATCH | NO | — | — |
| 11 | `202611010011_fix_student_lessons_policy.sql` | 1356 | 1356 | MATCH | NO | — | — |
| 12 | `202611010012_education_context.sql` | 1881 | 1881 | MATCH | NO | — | — |
| 13 | `202611010013_fix_correlated_policies.sql` | 4671 | 4671 | MATCH | NO | — | — |
| 14 | `202611010014_answer_keys_least_privilege.sql` | 1442 | 1442 | MATCH | NO | — | — |
| 15 | `202611010015_world_foundation.sql` | 4094 | 4094 | MATCH | NO | — | — |
| 16 | `202611010016_competitions_leaderboard.sql` | 55424 | 55424 | MATCH | YES | 55424 | MATCH |
| 17 | `202611010017_class_students.sql` | 2693 | 2693 | MATCH | YES | 2693 | MATCH |
| 18 | `202611010018_competition_winner_repair.sql` | 13553 | 13553 | MATCH | YES | 13553 | MATCH |
| 19 | `202611010019_lesson_contexts.sql` | 17786 | 17786 | MATCH | YES | 17786 | MATCH |
| 20 | `202611010020_lesson_context_provenance.sql` | 19171 | 19171 | MATCH | YES | 19171 | MATCH |
| 21 | `202611010021_phase5_intervention_intelligence.sql` | 18684 | 18684 | MATCH | YES | 18684 | MATCH |
| 22 | `202611010022_phase5_question_editing.sql` | 7926 | 7926 | MATCH | YES | 7926 | MATCH |
| 23 | `202611010023_phase5_persisted_evaluation.sql` | 3977 | 3977 | MATCH | YES | 3977 | MATCH |
| 24 | `202611010024_phase6_learning_recommendations.sql` | 19049 | 19049 | MATCH | YES | 19049 | MATCH |
| 25 | `202611010025_phase6_server_authorization.sql` | 9240 | 9240 | MATCH | YES | 9240 | MATCH |
| 26 | `202611010026_phase6_token_framing_fix.sql` | 2359 | 2359 | MATCH | YES | 2359 | MATCH |
| 27 | `202611010027_phase6_student_improvement_projection.sql` | 1798 | 1798 | MATCH | YES | 1798 | MATCH |
| 28 | `202611010028_phase6_scoped_refresh.sql` | 6690 | 6690 | MATCH | YES | 6690 | MATCH |
| 29 | `202611010029_phase7_xp_settlement.sql` | 21492 | 21492 | MATCH | YES | 21492 | MATCH |
| 30 | `202611010030_phase7_reversal_integrity.sql` | 1857 | 1857 | MATCH | YES | 1857 | MATCH |
| 31 | `202611010031_chapters.sql` | 3523 | 3523 | MATCH | YES | 3523 | MATCH |
| 32 | `202611010032_chapter_lesson_uniqueness.sql` | 2073 | 2073 | MATCH | YES | 2073 | MATCH |
| 33 | `202611010033_phase8_economy_schema.sql` | 33912 | 33912 | MATCH | YES | 33912 | MATCH |
| 34 | `202611010034_phase8_economy_auth_grant.sql` | 232 | 232 | MATCH | YES | 232 | MATCH |
| 35 | `202611010035_phase8_economy_actor.sql` | 9375 | 9375 | MATCH | YES | 9375 | MATCH |
| 36 | `202611010036_phase8_economy_internal_reads.sql` | 787 | 787 | MATCH | YES | 787 | MATCH |
| 37 | `202611010037_phase8_economy_lock_fix.sql` | 9231 | 9231 | MATCH | YES | 9231 | MATCH |
| 38 | `202611010038_phase8_staged_submission.sql` | 7135 | 7135 | MATCH | YES | 7135 | MATCH |
| 39 | `202611010039_phase8_classroom_ownership_lock.sql` | 1814 | 1814 | MATCH | YES | 1814 | MATCH |

## D. Aggregate Results

- ALL: 39 / 39 byte matches.
- PENDING: 24 / 24 byte matches.
- Missing versions: none.
- Duplicate versions: none.
- Unexpected versions: none.
- First mismatch: none.

## E. Generator Safety

- Sources are read with `fs.readFileSync` without an encoding, returning Buffers.
- Source Buffers are concatenated directly into the bundle.
- Only generated ASCII section markers and UTF-8 metadata headers are added.
- The verifier parses the explicit `BYTES: N` marker and extracts exactly N source bytes.
- Comparison uses `Buffer.equals`; no decoding, normalization, line-ending conversion, whitespace
  trimming, comment removal, or SQL parsing is performed.
- The verifier exits non-zero on any count, order, duplicate, missing, unexpected, or byte mismatch.

## F. Remaining Blockers

- Production baseline definitions remain unverified.
- Migration 021 is not fully applied in production.
- Recommendation chain 024–028 is absent in production.
- Production Vault secret metadata is absent.
- Economy chain 033–039 remains unverified.
- No staging rehearsal has occurred.
- PRECHECKS remains insufficient for deployment authorization.

Fixing encoding does not resolve any database blocker.

## Verdict

**PASS — candidate bundles are byte-verified and ready for the next independent review.**

A PASS does not mean staging execution, production deployment, migration safety, database verification, or
deployment authorization.
