import { getI18n } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";
import type { ObjectiveFact } from "@/lib/learning/analysis";

/**
 * Compact objective list. The evidence state decides whether any accuracy is shown at
 * all: below three answers the row states the count instead of a percentage.
 */
export async function ObjectiveEvidence({ objectives }: { objectives: ObjectiveFact[] }) {
  const { m, fmt } = await getI18n(teacherClassroom);
  const t = m.evidence;

  if (objectives.length === 0) {
    return <p className="mt-3 text-sm leading-6 text-ink-muted">{t.empty}</p>;
  }

  return (
    <ul className="mt-4 space-y-5">
      {objectives.map((objective) => {
        const percent = objective.evidenceState === "usable" && objective.accuracy !== null ? Math.round(objective.accuracy * 100) : null;
        return (
          <li key={objective.objectiveId ?? objective.statement}>
            <p className="flex items-baseline justify-between gap-4 text-sm leading-6">
              <span className="text-ink" dir="auto">{objective.statement}</span>
              {percent === null ? null : <span className="font-semibold tabular-nums text-ink">{fmt.percentValue(percent)}</span>}
            </p>
            {/* The bar is a block inside its track, so it grows from the reading start in both directions. */}
            <div aria-hidden="true" className="mt-2 h-3 overflow-hidden rounded-full bg-mint-100">
              {percent === null ? null : <div className={`fill-in h-full rounded-full ${percent < 60 ? "bg-gold-300" : "bg-plant-500"}`} style={{ width: `${percent}%` }} />}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {objective.evidenceState === "none"
                ? t.noAnswers
                : objective.evidenceState === "insufficient"
                  ? fmt.fill(t.needed, { n: fmt.number(objective.attempts) })
                  : fmt.plural(t.answers, objective.attempts)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
