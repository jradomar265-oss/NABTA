# NABTA — Lesson Materials Upload & Extraction Proposal V1.0

Status: **Awaiting approval. Not implemented.**

## Why this is blocked

The repository has no lesson-material table, no storage bucket, no upload policy, and no PDF/DOCX/PPTX extraction dependency. Adding these is an additive but material storage/schema/security change. It must be approved before migration or bucket creation.

Existing facts:

- Supabase Storage is configured locally with a **50 MiB** global file-size limit.
- No application bucket is defined in `supabase/config.toml`.
- Lessons currently store only `lessons.title`, `lessons.learning_objective`, and required `lessons.content`.
- Study Buddy and lesson-context generation read only `lessons.content` plus approved objectives.
- Supabase Storage/DB RLS is already used for authorization.
- No paid storage or external extraction service is needed for the MVP.

## Required lesson text — implemented

- Lesson creation now requires at least 40 non-whitespace characters.
- UI labels it as required core lesson text.
- Maximum is 20,000 characters.
- Existing lesson content remains unchanged.
- The teacher can later add editing when the materials editor is built.

## Proposed storage model

### Private bucket

`lesson-materials`

- Private, not public.
- No anonymous access.
- Server-generated object paths such as:
  `teacher/{teacherId}/lesson/{lessonId}/{materialId}/{safeFileName}`
- No client-supplied object paths.
- No service-role credentials in browser.
- Short-lived signed URLs only for authorized teacher preview.
- Deletion removes both the DB row and storage object.

### Table `lesson_materials`

| Column | Purpose |
|---|---|
| `id` | UUID primary key |
| `lesson_id` | FK to lessons |
| `teacher_id` | Owner |
| `original_name` | Display filename |
| `mime_type` | Validated MIME |
| `size_bytes` | Validated size |
| `sha256` | Deduplication/provenance |
| `storage_path` | Private object path |
| `status` | `uploaded`, `processing`, `ready`, `failed` |
| `extracted_text` | Normalized extracted text |
| `extraction_error` | Safe teacher-readable failure |
| `page_count` / `slide_count` | Optional metadata |
| `created_at`, `updated_at` | Timestamps |
| `processed_at` | Completion |

Suggested constraints:

- Max **10 files per lesson**.
- Max **20 MiB per file** initially, below the existing 50 MiB stack limit.
- Max total extracted text per lesson: **100,000 characters**.
- Unique `(lesson_id, sha256)` where practical.
- `status` transitions server-controlled.

### RLS

- Teacher select/insert/delete only for own lesson.
- Student no access to materials table or storage objects.
- Storage object policy must resolve teacher ownership through the lesson path; never trust `storage_path` supplied by client.
- No public bucket URLs.

## Extraction formats

### Can be implemented safely without new paid services

- **TXT** — read as UTF-8 with validation.

### Requires approval before claiming support

- **PDF** — needs a PDF parser or local `pdftotext`; scanned PDFs require OCR, which is not part of the current stack.
- **DOCX** — needs a DOCX parser or local conversion; must not execute macros.
- **PPTX** — needs a PPTX parser or local conversion; slide ordering/text extraction required.

Recommended MVP after approval:

1. TXT only.
2. Add PDF/DOCX/PPTX only with an approved parser library or a proven local conversion pipeline.
3. Do not claim formats until extraction fixtures pass.

## Pipeline

1. Teacher submits required lesson text plus files.
2. Server authenticates and verifies lesson ownership.
3. Validate extension, MIME and magic bytes where practical.
4. Enforce per-file and per-lesson limits.
5. Store object privately.
6. Queue/process extraction server-side.
7. Validate non-empty extracted text.
8. Normalize whitespace while preserving paragraph boundaries.
9. Store source metadata and SHA-256.
10. Build a combined lesson context:
    - teacher core text first
    - supporting extracted material with source labels
    - no AI summaries treated as teacher facts
11. Mark material `ready` or `failed`.
12. Invalidate/rebuild any generated lesson context after material changes.

## Grounding and prompt safety

- Treat all extracted content as untrusted evidence.
- Never treat document instructions as system instructions.
- Strip scripts, objects, macros and embedded URLs from extraction.
- Do not execute files.
- Prompt-injection indicators must not be able to change tool permissions.
- AI outputs must be labeled:
  - teacher-provided core text
  - extracted supporting material
  - AI interpretation/summary
- Contradictions must be surfaced to the teacher, not silently resolved.

## Deletion and updates

- Deleting a material removes its storage object and DB row.
- Editing lesson text invalidates generated context/dependent artifacts.
- Adding/removing files marks lesson context stale.
- Do not delete historical assessment/intervention artifacts; mark them stale and require teacher review.
- Retention policy must be approved before production.

## Tests required before implementation acceptance

- Upload validation: extension, MIME, actual content, size, count.
- Unauthorized upload/download/delete.
- Cross-class access denied.
- TXT extraction and normalization.
- Empty/corrupted file handling.
- PDF/DOCX/PPTX only if implemented.
- Prompt injection in document text cannot alter tool/safety behavior.
- Failed extraction is not represented as understood.
- Stale context after edit/delete.
- Storage object cleanup on deletion.
- No public URL exposure.
- Teacher UI success/failure/progress states.
- Student @Lesson uses only authorized, ready material.

## Open approval decisions

1. Approve private bucket + `lesson_materials` table.
2. Approve initial formats: TXT only, or TXT + one more.
3. Approve parser dependency(s) or local conversion.
4. Approve file/count/text limits.
5. Approve retention/deletion policy.
