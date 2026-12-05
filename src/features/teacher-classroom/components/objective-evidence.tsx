import type { ObjectiveFact } from "@/lib/learning/analysis";

/**
 * Compact objective list. The evidence state decides whether any accuracy is shown at
 * all: below three answers the row states the count instead of a percentage.
 */
export function ObjectiveEvidence({ objectives }: { objectives: ObjectiveFact[] }) {
  if (objectives.length === 0) {
    return <p className="mt-3 text-sm leading-6 text-ink-muted">No approved objectives yet. Draft and approve them for the assigned lessons first.</p>;
  }

  return (
    <ul className="mt-4 space-y-5">
      {objectives.map((objective) => {
        const percent = objective.evidenceState === "usable" && objective.accuracy !== null ? Math.round(objective.accuracy * 100) : null;
        return (
          <li key={objective.objectiveId ?? objective.statement}>
            <p className="flex items-baseline justify-between gap-4 text-sm leading-6">
              <span className="text-ink">{objective.statement}</span>
              {percent === null ? null : <span className="font-semibold tabular-nums text-ink">{percent}%</span>}
            </p>
            <div aria-hidden="true" className="mt-2 h-3 overflow-hidden rounded-full bg-mint-100">
              {percent === null ? null : <div className={`fill-in h-full rounded-full ${percent < 60 ? "bg-gold-300" : "bg-plant-500"}`} style={{ width: `${percent}%` }} />}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {objective.evidenceState === "none" ? "No answers yet" : objective.evidenceState === "insufficient" ? `${objective.attempts} of 3 answers needed` : `${objective.attempts} answers`}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
