import { runOrchestrationStep } from "@/app/actions/orchestration";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { planOrchestrationMock } from "@/lib/ai/orchestrator-mock";
import type { OrchestrationCapability } from "@/lib/ai/orchestrator";

export type OrchestrationPanelProps = {
  lessonId: string;
  teacherId: string;
  contextStatus: "draft" | "approved" | null;
  assessmentStatus: "draft" | "approved" | "published" | null;
  approvedObjectives: { id: string; statement: string }[];
  classrooms: { id: string; name: string }[];
  analysisClassroomIds: string[];
  interventions: { classroomId: string; objectiveId: string; status: string }[];
};

type StepState = "completed" | "awaiting_approval" | "ready" | "blocked";

const STEP_LABELS: Record<OrchestrationCapability, string> = {
  lesson_context: "Private lesson context",
  assessment: "Challenges",
  learning_analysis: "Learning analysis",
  intervention_plan: "Intervention plan",
};

const STEP_BLURB: Record<OrchestrationCapability, string> = {
  lesson_context: "Generate a private draft context for this lesson.",
  assessment: "Generate draft questions grounded in the approved objectives.",
  learning_analysis: "Interpret evidence for an assigned classroom.",
  intervention_plan: "Draft practice and a follow-up check for one objective.",
};

const STATE_LABEL: Record<StepState, string> = {
  completed: "Completed",
  awaiting_approval: "Awaiting approval",
  ready: "Ready",
  blocked: "Blocked",
};

const STATE_CLASS: Record<StepState, string> = {
  completed: "bg-lime-50 text-forest-800",
  awaiting_approval: "bg-gold-50 text-forest-800",
  ready: "bg-mint-50 text-forest-800",
  blocked: "bg-surface-muted text-ink-muted",
};

const DISPLAY_ORDER: OrchestrationCapability[] = [
  "lesson_context",
  "assessment",
  "learning_analysis",
  "intervention_plan",
];

/**
 * Server-rendered guided workflow surface on the existing teacher lesson cards.
 * It reuses the Task 1 plan foundation for step ids and the Task 2B executor via a
 * server action; every button submits exactly one step. Approval, publishing and
 * assignment still happen only in the existing panels below.
 */
export function OrchestrationPanel({
  lessonId,
  teacherId,
  contextStatus,
  assessmentStatus,
  approvedObjectives,
  classrooms,
  analysisClassroomIds,
  interventions,
}: OrchestrationPanelProps) {
  const plan = planOrchestrationMock({
    lessonId,
    teacherId,
    approvedObjectiveCount: approvedObjectives.length,
    hasApprovedLessonContext: contextStatus === "approved",
    includeIntervention: true,
  });
  const stepByCapability = new Map(plan.steps.map((step) => [step.capability, step]));
  const hasApprovedContext = contextStatus === "approved";
  const hasApprovedAssessment = assessmentStatus === "approved" || assessmentStatus === "published";

  const stateFor = (capability: OrchestrationCapability): { state: StepState; note: string } => {
    switch (capability) {
      case "lesson_context":
        if (contextStatus === "approved") return { state: "completed", note: "Approved by the teacher." };
        if (contextStatus === "draft") return { state: "awaiting_approval", note: "Review and approve it in the Private lesson context panel above." };
        return { state: "ready", note: "Creates a draft; nothing is visible to students." };
      case "assessment":
        if (assessmentStatus === "draft") return { state: "awaiting_approval", note: "Review questions and approve in the Challenges panel above." };
        if (hasApprovedAssessment) return { state: "completed", note: "Approved; publishing remains manual." };
        if (approvedObjectives.length === 0) return { state: "blocked", note: "Approve at least one learning objective first." };
        if (!hasApprovedContext) return { state: "blocked", note: "Approve the lesson context first." };
        return { state: "ready", note: "Creates a draft challenge set; nothing is published." };
      case "learning_analysis":
        if (analysisClassroomIds.length > 0) return { state: "completed", note: "An analysis exists for an assigned classroom." };
        if (!hasApprovedAssessment) return { state: "blocked", note: "Approve the challenge set first." };
        if (classrooms.length === 0) return { state: "blocked", note: "Assign this lesson to a classroom first." };
        return { state: "ready", note: "Runs for the selected classroom only." };
      case "intervention_plan": {
        const existing = interventions.find((row) => row.status === "draft");
        if (existing) return { state: "awaiting_approval", note: "Review and approve the intervention draft above." };
        if (interventions.length > 0) return { state: "completed", note: "An intervention plan already exists." };
        if (analysisClassroomIds.length === 0) return { state: "blocked", note: "Run the learning analysis first." };
        if (classrooms.length === 0) return { state: "blocked", note: "Assign this lesson to a classroom first." };
        if (approvedObjectives.length === 0) return { state: "blocked", note: "Approve an objective first." };
        return { state: "ready", note: "Creates a draft plan; assignment remains manual." };
      }
    }
  };

  const completedCount = DISPLAY_ORDER.filter((capability) => stateFor(capability).state === "completed").length;

  return (
    <div className="rounded-xl border border-line bg-mint-50/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-extrabold text-forest-800">Guided workflow</p>
          <p className="mt-0.5 text-[11.5px] text-ink-muted">One step per request. Every draft waits for your approval.</p>
        </div>
        <span className="rounded-md bg-white px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-forest-800">
          {completedCount}/{DISPLAY_ORDER.length} done
        </span>
      </div>

      <ol className="mt-3 grid gap-2 md:grid-cols-2">
        {DISPLAY_ORDER.map((capability, index) => {
          const step = stepByCapability.get(capability);
          const { state, note } = stateFor(capability);
          const needsClassroom = capability === "learning_analysis" || capability === "intervention_plan";
          const needsObjective = capability === "intervention_plan";
          return (
            <li className="rounded-lg border border-line bg-white p-3" key={capability}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12.5px] font-extrabold text-forest-800">
                  <span className="text-ink-muted">{index + 1}.</span> {STEP_LABELS[capability]}
                </p>
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.06em] ${STATE_CLASS[state]}`}>
                  {STATE_LABEL[state]}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-5 text-ink-muted">{STEP_BLURB[capability]}</p>
              <p className="mt-1 text-[11px] leading-5 text-ink-soft">{note}</p>

              {state === "ready" && step && (
                <form action={runOrchestrationStep} className="mt-2 flex flex-wrap items-end gap-2">
                  <input name="lessonId" type="hidden" value={lessonId} />
                  <input name="stepId" type="hidden" value={step.id} />
                  <input name="returnTo" type="hidden" value="/teacher" />
                  {capability === "intervention_plan" && <input name="includeIntervention" type="hidden" value="true" />}
                  {needsClassroom && (
                    <label className="min-w-[9rem] flex-1 text-[10.5px] font-bold text-ink-muted">
                      Classroom
                      <select className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-white px-2 text-[12px]" name="classroomId" required>
                        {classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                      </select>
                    </label>
                  )}
                  {needsObjective && (
                    <label className="min-w-[9rem] flex-1 text-[10.5px] font-bold text-ink-muted">
                      Objective
                      <select className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-white px-2 text-[12px]" name="objectiveId" required>
                        {approvedObjectives.map((objective) => <option key={objective.id} value={objective.id}>{objective.statement}</option>)}
                      </select>
                    </label>
                  )}
                  <PendingSubmitButton
                    className="press min-h-11 rounded-full bg-lime-500 px-4 text-[12px] font-extrabold text-forest-900 hover:bg-lime-600 disabled:opacity-70"
                    pendingLabel="Running step…"
                  >
                    Run step
                  </PendingSubmitButton>
                </form>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
