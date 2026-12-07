import { Icon } from "@/components/ui/icon";
import type { MyStep } from "@/lib/learning/my-plan";
import { getI18n } from "@/i18n/server";
import { studentPlan } from "@/i18n/messages/student-plan";

// The four parts of a step, in the words the plan page uses to explain it (studentPlan.stages).
const STAGES = ["read", "practise", "check", "mastered"] as const;

/** Where the student is on this step: 0 read, 1 practise, 2 check, 3 mastered. */
export function stageOf(step: MyStep) {
  if (step.status === "mastered") return 3;
  if (step.status === "needs_teacher" || step.check.open) return 2;
  return step.practiceAnswers > 0 ? 1 : 0;
}

/** The path of one step: four stops, the ones behind filled, the current one marked. */
export async function StageTrack({ step, className = "" }: { step: MyStep; className?: string }) {
  const { m } = await getI18n(studentPlan);
  const at = stageOf(step);
  const stuck = step.status === "needs_teacher";
  return (
    <ol aria-label={m.stages.label} className={`plan-track ${className}`}>
      {STAGES.map((name, index) => {
        const state = index < at || at === 3 ? "done" : index === at ? (stuck ? "stuck" : "now") : "later";
        return (
          <li aria-current={state === "now" || state === "stuck" ? "step" : undefined} data-state={state} key={name}>
            <span aria-hidden className="plan-dot">
              {state === "done" ? <Icon name="check" size={16} /> : null}
            </span>
            <span className="plan-stop">{m.stages[name]}</span>
          </li>
        );
      })}
    </ol>
  );
}
