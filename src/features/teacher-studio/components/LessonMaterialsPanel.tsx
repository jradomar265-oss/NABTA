import { deleteLessonMaterial, uploadLessonMaterial } from "@/app/actions/lesson-materials";
import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { teacherStudioMaterials } from "@/i18n/messages/teacher-studio-materials";
import { getI18n } from "@/i18n/server";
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

function formatBytes(bytes: number, size: Messages<typeof teacherStudioMaterials.en>["size"], fmt: Formatter): string {
  // One decimal and no digit grouping, as toFixed(1) produced before localization.
  const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false };
  if (bytes < 1024) return fmt.fill(size.bytes, { n: fmt.number(bytes, { useGrouping: false }) });
  if (bytes < 1024 * 1024) return fmt.fill(size.kilobytes, { n: fmt.number(bytes / 1024, oneDecimal) });
  return fmt.fill(size.megabytes, { n: fmt.number(bytes / (1024 * 1024), oneDecimal) });
}

function kindLabel(mime: string): string {
  if (mime === "application/pdf") return "PDF";
  if (mime.includes("wordprocessingml")) return "DOCX";
  return "TXT";
}

export async function LessonMaterialsPanel({ lessonId, material }: { lessonId: string; material: LessonMaterialRow | null }) {
  const { m, fmt } = await getI18n(teacherStudioMaterials);
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-ink">{m.title}</p>
            <p className="mt-0.5 text-xs leading-5 text-ink-muted">
              {m.intro}
            </p>
          </div>
          {material ? <span className="rounded-md bg-mint-100 px-2 py-0.5 text-xs font-semibold text-forest-900">{kindLabel(material.mime_type)}</span> : null}
        </div>

        {material ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{material.original_filename}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {fmt.fill(m.summary, { size: formatBytes(material.size_bytes, m.size, fmt), status: material.extraction_status === "ready" ? m.extracted : m.extractionFailed })}
              </p>
              {material.extraction_error ? <p className="mt-1 text-xs text-danger-700">{material.extraction_error}</p> : null}
            </div>
            <form action={deleteLessonMaterial}>
              <input name="materialId" type="hidden" value={material.id} />
              <MaterialSubmitButton label={m.remove} pendingLabel={m.removing} />
            </form>
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-dashed border-line-strong bg-surface p-3 text-xs text-ink-muted">
            {m.empty}
          </p>
        )}
      </div>

      <form action={uploadLessonMaterial} className="rounded-lg border border-line bg-surface p-3">
        <input name="lessonId" type="hidden" value={lessonId} />
        <label className="block text-xs font-semibold text-ink" htmlFor={`material-${lessonId}`}>
          {material ? m.replaceLabel : m.addLabel}
        </label>
        <input
          accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="mt-2 block min-h-11 w-full cursor-pointer rounded-lg border border-line-strong bg-surface px-2 py-1.5 text-xs file:me-3 file:rounded-md file:border-0 file:bg-mint-100 file:px-2 file:py-1 file:text-xs file:font-semibold file:text-forest-900"
          id={`material-${lessonId}`}
          name="material"
          required
          type="file"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-ink-muted">{m.validated}</span>
          <MaterialSubmitButton label={material ? m.replace : m.upload} pendingLabel={m.extracting} />
        </div>
      </form>
    </div>
  );
}
