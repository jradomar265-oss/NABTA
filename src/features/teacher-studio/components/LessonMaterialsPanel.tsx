import { deleteLessonMaterial, uploadLessonMaterial } from "@/app/actions/lesson-materials";
import { MaterialSubmitButton } from "./MaterialSubmitButton";

export type LessonMaterialRow = {
  id: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  extraction_status: string;
  extraction_error: string | null;
  updated_at: string;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function kindLabel(mime: string): string {
  if (mime === "application/pdf") return "PDF";
  if (mime.includes("wordprocessingml")) return "DOCX";
  return "TXT";
}

export function LessonMaterialsPanel({ lessonId, material }: { lessonId: string; material: LessonMaterialRow | null }) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-paper-50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[12.5px] font-bold text-ink">Supporting material</p>
            <p className="mt-0.5 text-[11.5px] leading-5 text-ink-muted">
              Private evidence for this lesson. TXT, PDF or DOCX, up to 5 MB.
            </p>
          </div>
          {material ? <span className="rounded-md bg-mint-100 px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-forest-900">{kindLabel(material.mime_type)}</span> : null}
        </div>

        {material ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-3">
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-bold text-ink">{material.original_filename}</p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {formatBytes(material.size_bytes)} · {material.extraction_status === "ready" ? "Text extracted" : "Extraction failed"}
              </p>
              {material.extraction_error ? <p className="mt-1 text-[11px] text-danger-700">{material.extraction_error}</p> : null}
            </div>
            <form action={deleteLessonMaterial}>
              <input name="materialId" type="hidden" value={material.id} />
              <MaterialSubmitButton label="Remove" pendingLabel="Removing…" />
            </form>
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-dashed border-line-strong bg-white p-3 text-[12px] text-ink-muted">
            No supporting material yet. The core lesson text remains the source of truth.
          </p>
        )}
      </div>

      <form action={uploadLessonMaterial} className="rounded-lg border border-line bg-white p-3">
        <input name="lessonId" type="hidden" value={lessonId} />
        <label className="block text-[12px] font-bold text-ink" htmlFor={`material-${lessonId}`}>
          {material ? "Replace supporting material" : "Add supporting material"}
        </label>
        <input
          accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="mt-2 block min-h-10 w-full cursor-pointer rounded-lg border border-line-strong bg-white px-2 py-1.5 text-[12px] file:mr-3 file:rounded-md file:border-0 file:bg-forest-50 file:px-2 file:py-1 file:text-[11.5px] file:font-bold file:text-forest-900"
          id={`material-${lessonId}`}
          name="material"
          required
          type="file"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10.5px] text-ink-muted">Validated by content, not extension alone.</span>
          <MaterialSubmitButton label={material ? "Replace material" : "Upload material"} pendingLabel="Extracting…" />
        </div>
      </form>
    </div>
  );
}
