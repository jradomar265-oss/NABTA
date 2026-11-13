import type { ObjectiveFact } from "@/lib/learning/analysis";

/**
 * Compact objective list. The evidence state decides whether any accuracy is shown at
 * all — below three answers the row states the count instead of a percentage.
 */
export function ObjectiveEvidence({ objectives }: { objectives: ObjectiveFact[] }) {
  if (objectives.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-ink-muted">
        No approved objectives yet. Draft and approve objectives for the assigned lessons first.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-line">
      {objectives.map((objective) => (
        <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3" key={objective.objectiveId ?? objective.statement}>
          <p className="min-w-0 max-w-[46ch] text-[12.5px] font-semibold leading-5 text-ink">{objective.statement}</p>
          <div className="shrink-0 text-right">
            {objective.evidenceState === "usable" && objective.accuracy !== null ? (
              <>
                <p className="text-[13px] font-extrabold tabular-nums text-forest-800">
                  {Math.round(objective.accuracy * 1000) / 10}%
                </p>
                <p className="text-[10px] tabular-nums text-ink-muted">n={objective.attempts}</p>
              </>
            ) : objective.evidenceState === "none" ? (
              <p className="text-[11px] font-semibold text-ink-muted">No evidence yet</p>
            ) : (
              <p className="text-[11px] font-semibold text-ink-muted">Insufficient evidence</p>
            )}
            {objective.evidenceState === "insufficient" ? (
              <p className="text-[10px] tabular-nums text-ink-muted">{objective.attempts} of 3 answers needed</p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
