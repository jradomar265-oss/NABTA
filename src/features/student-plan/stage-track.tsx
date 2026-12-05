import { Icon } from "@/components/ui/icon";
import type { MyStep } from "@/lib/learning/my-plan";

// The four parts of a step, in the words the plan page uses to explain it.
const STAGES = ["Read", "Practise", "Check", "Mastered"] as const;

/** Where the student is on this step: 0 read, 1 practise, 2 check, 3 mastered. */
export function stageOf(step: MyStep) {
  if (step.status === "mastered") return 3;
  if (step.status === "needs_teacher" || step.check.open) return 2;
  return step.practiceAnswers > 0 ? 1 : 0;
}

/** The path of one step: four stops, the ones behind filled, the current one marked. */
export function StageTrack({ step, className = "" }: { step: MyStep; className?: string }) {
  const at = stageOf(step);
  const stuck = step.status === "needs_teacher";
  return (
    <ol aria-label="Your progress on this part" className={`plan-track ${className}`}>
      {STAGES.map((name, index) => {
        const state = index < at || at === 3 ? "done" : index === at ? (stuck ? "stuck" : "now") : "later";
        return (
          <li aria-current={state === "now" || state === "stuck" ? "step" : undefined} data-state={state} key={name}>
            <span aria-hidden className="plan-dot">
              {state === "done" ? <Icon name="check" size={16} /> : null}
            </span>
            <span className="plan-stop">{name}</span>
          </li>
        );
      })}
    </ol>
  );
}
