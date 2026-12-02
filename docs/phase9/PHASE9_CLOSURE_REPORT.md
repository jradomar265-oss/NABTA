# Phase 9 — Formal Closure Report

**Status:** COMPLETE & CLOSED  
**Closure date:** 2026-11-30  
**Environment:** isolated disposable local Supabase project `nabta_phase8_a_20261128`

## 1. Completed Scope

- P9-1 private lesson-material storage foundation.
- P9-2 authenticated teacher upload/replace/remove UI.
- P9-3 deterministic TXT, PDF and DOCX extraction.
- P9-4 provider-independent material-aware lesson-context handoff.
- P9-5 material lifecycle, cleanup and regression coverage.

## 2. Migration and Schema

Migration applied:

```text
supabase/migrations/202611010040_phase9_lesson_materials.sql
```

Migration ledger: **40/40** versions recorded.

New schema:

- `public.lesson_materials` — one active material per lesson.
- Private bucket `lesson-materials`.
- RLS enabled; four teacher-owner policies.
- Four private storage-object policies.
- Constraints: 5 MB maximum, allowed MIME types, SHA-256 checksum, extraction status and 20,000-character extracted-text limit.

## 3. Storage Configuration

- Bucket: `lesson-materials`
- Public: **false**
- File size limit: **5,242,880 bytes (5 MB)**
- Allowed MIME types:
  - `text/plain`
  - `application/pdf`
  - `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
- Object paths are server-generated: `<lesson_id>/<random_uuid>.<ext>`.
- No public URL is issued.

## 4. Extraction

Supported:

- TXT — UTF-8 validation, binary/NUL rejection, empty rejection.
- PDF — text-based PDFs only, 100-page cap, explicit no-OCR limitation.
- DOCX — WordprocessingML text extraction; no macros executed.

Shared limits:

- Raw file maximum: 5 MB.
- Extracted text maximum: 20,000 characters.
- Unsupported type, MIME/extension mismatch, malformed archive/PDF, empty text and invalid encoding are rejected.

Dependencies added:

- Production: `pdfjs-dist`, `mammoth`.
- Test-only: `jszip`, `pdf-lib`, `tsx`.

## 5. Context Handoff

`LessonContextSource` now accepts optional approved material entries:

```ts
materials?: Array<{ filename: string; text: string }>
```

The lesson-context core loads only:

- materials for the authenticated teacher’s lesson,
- `extraction_status = 'ready'`,
- at most three materials and 6,000 material characters total.

The mock generator consumes material text deterministically. No live provider call was made. `AI_PROVIDER=mock`.

## 6. Test Evidence

### Extraction

```text
TXT=PASS PDF=PASS DOCX=PASS
MALFORMED=REJECTED MIME_MISMATCH=REJECTED EMPTY=REJECTED
```

### Storage and RLS

```text
Teacher A upload = 200
Teacher A metadata insert = 201
Teacher B/list = 0
Student/list = 0
Teacher B/table = 0
Student/table = 0
Public URL = 400
```

### Lifecycle

```text
Upload 1 = 200
Metadata 1 = 201
Upload 2 = 200
Metadata replacement = 200
Old object deletion = 200
Metadata points to replacement path
Cleanup = PASS
```

### Context handoff

```text
PHASE9_CONTEXT_HANDOFF=PASS
```

### Regression

- Phase D read-only suite: **11/11 groups PASS**
- TypeScript typecheck: **PASS**
- Targeted ESLint: **PASS**
- Production build: **PASS**

## 7. UI

Teacher Studio now includes a supporting-material panel per lesson:

- TXT/PDF/DOCX file selection.
- Pending/upload/extraction state.
- File name and size display.
- Success and validation error messaging.
- Replace and remove actions.
- Empty state.
- Existing visual identity and components preserved.

The panel and server actions compile and build. A full authenticated browser interaction test was not executed; this remains a documented verification limitation, not a claimed pass.

## 8. Cleanup and Final State

- `lesson_materials`: 0 rows.
- `lessons`: 0 synthetic rows.
- `storage.objects` for the bucket: 0 rows.
- Bucket remains private.
- Five synthetic Auth accounts preserved.
- Two classrooms and three memberships preserved.
- Wallets remain zero.
- No Production or existing Staging access.

Final backup:

```text
C:\Users\gamex\AppData\Local\Temp\nabta_phase9_final_20261130_134406.dump
```

## 9. Known Limitations

- Authenticated browser UI interaction was not executed end-to-end.
- OCR is not supported.
- PDF extraction is limited to text-based PDFs; scanned PDFs are rejected/empty.
- DOCX extraction is bounded by the 5 MB file cap but does not perform a separate full archive-expansion audit.
- Storage-object deletion and metadata deletion are compensating operations, not a distributed transaction; failures are surfaced and old state is preserved where possible.
- Phase 9 establishes material handoff only; live material-aware AI and agent runtime remain Phase 10.

## 10. Phase 10 Readiness

Phase 10 may begin. It may consume approved, ready lesson materials through the Phase 9 handoff, subject to its own AI/live-provider authorization.
