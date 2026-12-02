# NABTA — Verifier Hardening Report

## A. Executive Verdict

**CONDITIONAL PASS — generator and verifier are hardened and all positive/negative tests pass; the only remaining process limitation is that pre-regeneration bundle hashes were not captured before the new framing replaced the prior artifacts.**

No database, SQL, Vault, environment, Git or original migration/deployment changes were made.

## B. Exact Files Changed

All changes are restricted to `deployment-review/`:

- `deployment-review/candidate-lib.mjs` — new shared generator/verifier library
- `deployment-review/generate-candidate-bundles.mjs` — hardened generator
- `deployment-review/verify-candidate-bundles.mjs` — hardened verifier
- `deployment-review/test-verifier-negative-cases.mjs` — new negative tests
- `deployment-review/ALL_MIGRATIONS.candidate.sql` — regenerated
- `deployment-review/PENDING_MIGRATIONS.candidate.sql` — regenerated
- `deployment-review/ENCODING_REPAIR_REPORT.md` — historical note only
- `deployment-review/VERIFIER_HARDENING_REPORT.md` — this report

No original migration source, `supabase/ALL_MIGRATIONS.sql`, `supabase/PENDING_MIGRATIONS.sql`, manifest, security review, PRECHECKS or other file was changed.

## C. Generator Changes

- Canonical version set is fixed independently of directory contents:
  - ALL: `0001`–`0039`
  - PENDING: `0016`–`0039`
- Filename validation:
  - exact `20261101<4-digit-version>_<slug>.sql` structure
  - unique filename
  - unique numeric version
  - no missing canonical version
  - no unexpected version
  - exact source count
- Source bodies are read with `fs.readFileSync` as Buffers; no text decoding.
- Source Buffers are concatenated directly; line endings and UTF-8 bytes are preserved.
- Source bodies containing the reserved `NABTA-CANDIDATE-` marker prefix are rejected.
- Repository root is resolved from `import.meta.url`, not hardcoded.
- Output paths are fixed inside `deployment-review/`.
- Section framing is deterministic and length-prefixed:
  - phase header
  - source header
  - `BEGIN ... BYTES: <actual buffer length>`
  - exact source bytes
  - exact end marker
- No source filename is used as a filesystem output path.

## D. Verifier Changes

- Canonical expected sets are fixed to `0001–0039` and `0016–0039`.
- Source discovery independently validates filenames and numeric uniqueness.
- Parsing is sequential and strict; it does not search for markers while ignoring surrounding bytes.
- Every byte is accounted for:
  - exact bundle header;
  - exact phase header when the phase changes;
  - exact source header;
  - exact begin marker and declared source length;
  - exact source body compared with `Buffer.equals`;
  - exact end marker;
  - no trailing bytes.
- Bytes before the first section, between sections, and after the last section are rejected.
- Truncation, extra bytes, changed bodies, changed lengths and reordered sections fail.
- LF/CRLF and all source bytes are compared without normalization.
- Any failure exits non-zero.

## E. Positive Test Results

```text
ALL expected=39 sections=39
PENDING expected=24 sections=24
ALL failures: 0
PENDING failures: 0
VERDICT PASS
```

### Migration-by-migration byte results

| # | Migration | Source bytes | ALL | PENDING |
|---:|---|---:|---|---|
| 1 | `202611010001_profiles.sql` | 1957 | MATCH | — |
| 2 | `202611010002_stage3_learning_core.sql` | 6559 | MATCH | — |
| 3 | `202611010003_lesson_study_progress.sql` | 2377 | MATCH | — |
| 4 | `202611010004_stage4_ai_lesson_understanding.sql` | 3979 | MATCH | — |
| 5 | `202611010005_stage5_challenges.sql` | 6806 | MATCH | — |
| 6 | `202611010006_stage6_study_quests.sql` | 10989 | MATCH | — |
| 7 | `202611010007_stage7_learning_analysis.sql` | 2598 | MATCH | — |
| 8 | `202611010008_stage8_companion.sql` | 2899 | MATCH | — |
| 9 | `202611010009_stage8_interventions.sql` | 3050 | MATCH | — |
| 10 | `202611010010_stage9_comparability.sql` | 1332 | MATCH | — |
| 11 | `202611010011_fix_student_lessons_policy.sql` | 1356 | MATCH | — |
| 12 | `202611010012_education_context.sql` | 1881 | MATCH | — |
| 13 | `202611010013_fix_correlated_policies.sql` | 4671 | MATCH | — |
| 14 | `202611010014_answer_keys_least_privilege.sql` | 1442 | MATCH | — |
| 15 | `202611010015_world_foundation.sql` | 4094 | MATCH | — |
| 16 | `202611010016_competitions_leaderboard.sql` | 55424 | MATCH | MATCH |
| 17 | `202611010017_class_students.sql` | 2693 | MATCH | MATCH |
| 18 | `202611010018_competition_winner_repair.sql` | 13553 | MATCH | MATCH |
| 19 | `202611010019_lesson_contexts.sql` | 17786 | MATCH | MATCH |
| 20 | `202611010020_lesson_context_provenance.sql` | 19171 | MATCH | MATCH |
| 21 | `202611010021_phase5_intervention_intelligence.sql` | 18684 | MATCH | MATCH |
| 22 | `202611010022_phase5_question_editing.sql` | 7926 | MATCH | MATCH |
| 23 | `202611010023_phase5_persisted_evaluation.sql` | 3977 | MATCH | MATCH |
| 24 | `202611010024_phase6_learning_recommendations.sql` | 19049 | MATCH | MATCH |
| 25 | `202611010025_phase6_server_authorization.sql` | 9240 | MATCH | MATCH |
| 26 | `202611010026_phase6_token_framing_fix.sql` | 2359 | MATCH | MATCH |
| 27 | `202611010027_phase6_student_improvement_projection.sql` | 1798 | MATCH | MATCH |
| 28 | `202611010028_phase6_scoped_refresh.sql` | 6690 | MATCH | MATCH |
| 29 | `202611010029_phase7_xp_settlement.sql` | 21492 | MATCH | MATCH |
| 30 | `202611010030_phase7_reversal_integrity.sql` | 1857 | MATCH | MATCH |
| 31 | `202611010031_chapters.sql` | 3523 | MATCH | MATCH |
| 32 | `202611010032_chapter_lesson_uniqueness.sql` | 2073 | MATCH | MATCH |
| 33 | `202611010033_phase8_economy_schema.sql` | 33912 | MATCH | MATCH |
| 34 | `202611010034_phase8_economy_auth_grant.sql` | 232 | MATCH | MATCH |
| 35 | `202611010035_phase8_economy_actor.sql` | 9375 | MATCH | MATCH |
| 36 | `202611010036_phase8_economy_internal_reads.sql` | 787 | MATCH | MATCH |
| 37 | `202611010037_phase8_economy_lock_fix.sql` | 9231 | MATCH | MATCH |
| 38 | `202611010038_phase8_staged_submission.sql` | 7135 | MATCH | MATCH |
| 39 | `202611010039_phase8_classroom_ownership_lock.sql` | 1814 | MATCH | MATCH |

## F. Negative Test Results

All 15 tests produced the expected FAIL result:

| # | Test | Actual result |
|---:|---|---|
| 01 | Executable SQL between sections | Rejected at next source header |
| 02 | Executable SQL before first section | Rejected at first phase header |
| 03 | Executable SQL after last section | Rejected as unaccounted trailing bytes |
| 04 | Remove one section | Rejected at first section frame |
| 05 | Duplicate a section | Rejected as unexpected/reordered section |
| 06 | Reorder two sections | Rejected at phase/source order |
| 07 | Change body byte | Rejected as body mismatch at byte 10 |
| 08 | Truncate source body | Rejected at end marker |
| 09 | Increase declared byte length | Rejected at begin marker |
| 10 | Decrease declared byte length | Rejected at begin marker |
| 11 | Replace 0001 with 0099 | Rejected as unexpected version and missing expected version |
| 12 | Duplicate numeric version | Rejected as duplicate numeric version |
| 13 | Unexpected source version | Rejected by canonical source validation |
| 14 | Remove expected source | Rejected by canonical source validation |
| 15 | Marker-like source body | Rejected as body mismatch and generator collision guard |

```text
NEGATIVE TESTS: 15 / 15 passed as expected failures
```

## G. Integrity Evidence

Final candidate files:

| Bundle | Bytes | SHA-256 |
|---|---:|---|
| `ALL_MIGRATIONS.candidate.sql` | 334630 | `51f6961ea890b2293ff5e0669735a96d1e16a333ddc65174cf4b2bfe6067eda3` |
| `PENDING_MIGRATIONS.candidate.sql` | 275481 | `18873491038c1361c4f6761943f0e36849c8f35c42d6df9e8c0eb5c2a45ca75d` |

- ALL sections: 39.
- PENDING sections: 24.
- Canonical versions: `0001–0039` and `0016–0039`.
- Source body matches: 39/39 ALL, 24/24 PENDING.
- Missing versions: none.
- Duplicate versions: none.
- Unexpected versions: none.
- First mismatch: none.

The pre-regeneration hashes were not captured before the new hardened framing replaced the previous artifacts. This is a process-evidence limitation, not a byte mismatch.

## H. Remaining Blockers

- Production baseline definitions remain unverified.
- Migration 021 is not fully applied in Production.
- Recommendation chain 024–028 is absent in Production.
- Production Vault secret metadata is absent.
- Economy chain 033–039 remains unverified.
- PRECHECKS remains insufficient for deployment authorization.
- No staging rehearsal has been performed.

## I. Authorization Boundary

This report verifies only the local candidate generator and verifier. It does not authorize SQL execution, staging execution, Production deployment, Vault changes, secret changes, migration application or any other database action.
