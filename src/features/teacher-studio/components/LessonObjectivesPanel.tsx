import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { addObjective, analyzeLesson, approveLessonObjectives, deleteObjective, updateObjective } from "@/app/actions/lesson-objectives";
import type { AiSetup } from "@/lib/ai/types";
import { common } from "@/i18n/messages/common";
import { teacherStudioObjectives } from "@/i18n/messages/teacher-studio-objectives";
import { getI18n, getMessages } from "@/i18n/server";

export type LessonObjective = {
  id: string;
  position: number;
  statement: string;
  skills: string[];
  evidence: string;
  source: "ai" | "teacher";
  approved: boolean;
};

export type LastRun = {
  status: "succeeded" | "failed";
  provider: string;
  model: string;
  duration_ms: number;
  objective_count: number;
  repaired: boolean;
  error_message: string | null;
  created_at: string;
};

/**
 * Teacher review surface for AI-generated learning objectives.
 *
 * AI output is never trusted implicitly: it arrives unapproved, is labelled by
 * source, and is editable. Only approved objectives reach students.
 */
export async function LessonObjectivesPanel({
  lessonId,
  objectives,
  lastRun,
  setup,
}: {
  lessonId: string;
  objectives: LessonObjective[];
  lastRun: LastRun | null;
  setup: AiSetup;
}) {
  const { m, fmt } = await getI18n(teacherStudioObjectives);
  const c = await getMessages(common);
  const approved = objectives.filter((objective) => objective.approved).length;

  return (
    <div className="mt-4 space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-ink">{m.title}</h4>
          <p className="text-xs text-ink-soft">
            {objectives.length === 0 ? m.nothingYet : fmt.fill(m.summary, { total: fmt.number(objectives.length), approved: fmt.number(approved) })}
          </p>
        </div>
        <form action={analyzeLesson}>
          <input name="lessonId" type="hidden" value={lessonId} />
          <PendingSubmitButton className="min-h-11 press rounded-full bg-plant-600 px-4 text-sm font-semibold text-white hover:bg-plant-700">
            {objectives.length === 0 ? m.analyse : m.reanalyse}
          </PendingSubmitButton>
        </form>
      </div>

      <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">{m.aiDraft}</p>

      {lastRun && (
        <p
          className={`rounded-lg px-3 py-2 text-xs leading-5 ${lastRun.status === "failed" ? "bg-surface-muted text-ink-soft" : "bg-surface text-ink-soft"}`}
          role={lastRun.status === "failed" ? "alert" : "status"}
        >
          <span className="flex flex-wrap gap-x-3 tabular-nums">
            <span>{m.lastRun[lastRun.status] ?? lastRun.status}</span>
            <span>{lastRun.provider}{lastRun.model ? ` (${lastRun.model})` : ""}</span>
            <span>{fmt.fill(m.duration, { ms: fmt.number(lastRun.duration_ms, { useGrouping: false }) })}</span>
            <span>{fmt.plural(m.objectiveCount, lastRun.objective_count)}</span>
            {lastRun.repaired ? <span>{m.repaired}</span> : null}
          </span>
          {lastRun.error_message ? <span className="mt-1 block">{lastRun.error_message}</span> : null}
        </p>
      )}

      {objectives.length > 0 && (
        <div className="space-y-3">
          {objectives.map((objective, index) => (
            <div className="rounded-lg border border-line bg-surface p-3" key={objective.id}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-soft">#{fmt.number(index + 1)}</span>
                <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-medium text-ink-soft">
                  {objective.source === "ai" ? m.sourceAi : m.sourceTeacher}
                </span>
                {objective.approved && <span className="rounded-full bg-forest-700 px-3 py-1 text-xs font-medium text-white">{m.approved}</span>}
                {!objective.approved && <span className="rounded-full bg-gold-100 px-3 py-1 text-xs font-medium text-ink">{m.draftHidden}</span>}
              </div>

              {objective.evidence && (
                <p className="mt-2 border-s-2 border-line ps-2 text-xs italic leading-5 text-ink-soft">{fmt.fill(m.evidence, { text: objective.evidence })}</p>
              )}

              <form action={updateObjective} className="mt-2 space-y-2">
                <input name="objectiveId" type="hidden" value={objective.id} />
                <label className="block text-xs font-semibold text-ink-soft">
                  {m.objective}
                  <textarea className="mt-1 min-h-16 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal" defaultValue={objective.statement} maxLength={500} name="statement" required />
                </label>
                <label className="block text-xs font-semibold text-ink-soft">
                  {m.skills} <span className="font-normal text-ink-soft">{m.skillsHint}</span>
                  <input className="mt-1 min-h-11 w-full rounded-lg border border-line px-2 text-sm font-normal" defaultValue={objective.skills.join(", ")} maxLength={300} name="skills" />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-ink-soft min-h-11">
                    <input defaultChecked={objective.approved} name="approved" type="checkbox" />
                    {m.approvedForStudents}
                  </label>
                  <button className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50" type="submit">
                    {c.actions.save}
                  </button>
                </div>
              </form>

              <form action={deleteObjective} className="mt-2">
                <input name="objectiveId" type="hidden" value={objective.id} />
                <button className="inline-flex min-h-11 items-center text-xs font-semibold text-ink-soft underline" type="submit">
                  {m.remove}
                </button>
              </form>
            </div>
          ))}

          {approved < objectives.length && (
            // No "approve all": the teacher ticks each draft after reading it, and only those are approved.
            <form action={approveLessonObjectives} className="rounded-lg border border-line bg-surface-muted p-3">
              <input name="lessonId" type="hidden" value={lessonId} />
              <fieldset>
                <legend className="text-sm font-semibold text-ink">{m.reviewTitle}</legend>
                <p className="mt-1 text-xs leading-5 text-ink-soft">{m.reviewHint}</p>
                <ul className="mt-2 space-y-1">
                  {objectives.map((objective, index) => objective.approved ? null : (
                    <li key={objective.id}>
                      <label className="flex min-h-11 items-start gap-3 rounded-lg px-2 py-2 text-sm text-ink hover:bg-surface">
                        <input className="mt-1 size-4 shrink-0" name="objectiveId" type="checkbox" value={objective.id} />
                        <span>
                          <span className="font-semibold">#{fmt.number(index + 1)}</span>{" "}
                          {objective.statement}
                          <span className="ms-2 text-xs text-ink-soft">{objective.source === "ai" ? m.sourceAi : m.sourceTeacher}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
              <button className="mt-2 min-h-11 press rounded-full bg-plant-600 px-4 text-sm font-semibold text-white hover:bg-plant-700" type="submit">
                {m.approveTicked}
              </button>
            </form>
          )}
        </div>
      )}

      <form action={addObjective} className="space-y-2 border-t border-line pt-3">
        <input name="lessonId" type="hidden" value={lessonId} />
        <label className="block text-xs font-semibold text-ink-soft">
          {m.addOwn}
          <input className="mt-1 min-h-11 w-full rounded-lg border border-line px-2 text-sm font-normal" maxLength={500} name="statement" placeholder={m.addPlaceholder} required />
        </label>
        <button className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50" type="submit">
          {m.addDraft}
        </button>
      </form>
    </div>
  );
}
