import { runOrchestrationStep } from "@/app/actions/orchestration";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { planOrchestrationMock } from "@/lib/ai/orchestrator-mock";
import type { OrchestrationCapability } from "@/lib/ai/orchestrator";
import { teacherStudioOrchestration } from "@/i18n/messages/teacher-studio-orchestration";
import { getI18n } from "@/i18n/server";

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

/** Step names, blurbs and state labels live in the teacher-studio-orchestration catalogue. */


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
export async function OrchestrationPanel({
  lessonId,
  teacherId,
  contextStatus,
  assessmentStatus,
  approvedObjectives,
  classrooms,
  analysisClassroomIds,
  interventions,
}: OrchestrationPanelProps) {
  const { m, fmt } = await getI18n(teacherStudioOrchestration);
  const n = m.notes;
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
        if (contextStatus === "approved") return { state: "completed", note: n.contextApproved };
        if (contextStatus === "draft") return { state: "awaiting_approval", note: n.contextDraft };
        return { state: "ready", note: n.contextReady };
      case "assessment":
        if (assessmentStatus === "draft") return { state: "awaiting_approval", note: n.assessmentDraft };
        if (hasApprovedAssessment) return { state: "completed", note: n.assessmentApproved };
        if (approvedObjectives.length === 0) return { state: "blocked", note: n.needObjective };
        if (!hasApprovedContext) return { state: "blocked", note: n.needContext };
        return { state: "ready", note: n.assessmentReady };
      case "learning_analysis":
        if (analysisClassroomIds.length > 0) return { state: "completed", note: n.analysisDone };
        if (!hasApprovedAssessment) return { state: "blocked", note: n.needAssessment };
        if (classrooms.length === 0) return { state: "blocked", note: n.needClassroom };
        return { state: "ready", note: n.analysisReady };
      case "intervention_plan": {
        const existing = interventions.find((row) => row.status === "draft");
        if (existing) return { state: "awaiting_approval", note: n.interventionDraft };
        if (interventions.length > 0) return { state: "completed", note: n.interventionDone };
        if (analysisClassroomIds.length === 0) return { state: "blocked", note: n.needAnalysis };
        if (classrooms.length === 0) return { state: "blocked", note: n.needClassroom };
        if (approvedObjectives.length === 0) return { state: "blocked", note: n.needApprovedObjective };
        return { state: "ready", note: n.interventionReady };
      }
    }
  };

  const completedCount = DISPLAY_ORDER.filter((capability) => stateFor(capability).state === "completed").length;

  return (
    <div className="rounded-xl border border-line bg-mint-50/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-forest-800">{m.title}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{m.intro}</p>
        </div>
        <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-semibold text-forest-800">
          {fmt.fill(m.progress, { done: fmt.number(completedCount), total: fmt.number(DISPLAY_ORDER.length) })}
        </span>
      </div>

      <ol className="mt-3 grid gap-2 md:grid-cols-2">
        {DISPLAY_ORDER.map((capability, index) => {
          const step = stepByCapability.get(capability);
          const { state, note } = stateFor(capability);
          const needsClassroom = capability === "learning_analysis" || capability === "intervention_plan";
          const needsObjective = capability === "intervention_plan";
          return (
            <li className="rounded-lg border border-line bg-surface p-3" key={capability}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-forest-800">
                  <span className="text-ink-muted">{fmt.number(index + 1)}.</span> {m.steps[capability]}
                </p>
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${STATE_CLASS[state]}`}>
                  {m.states[state]}
                </span>
              </div>
              <p className="mt-1 text-xs leading-5 text-ink-muted">{m.blurbs[capability]}</p>
              <p className="mt-1 text-xs leading-5 text-ink-soft">{note}</p>

              {state === "ready" && step && (
                <form action={runOrchestrationStep} className="mt-2 flex flex-wrap items-end gap-2">
                  <input name="lessonId" type="hidden" value={lessonId} />
                  <input name="stepId" type="hidden" value={step.id} />
                  <input name="returnTo" type="hidden" value="/teacher" />
                  {capability === "intervention_plan" && <input name="includeIntervention" type="hidden" value="true" />}
                  {needsClassroom && (
                    <label className="min-w-[9rem] flex-1 text-xs font-semibold text-ink-muted">
                      {m.classroom}
                      <select className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2 text-xs" name="classroomId" required>
                        {classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                      </select>
                    </label>
                  )}
                  {needsObjective && (
                    <label className="min-w-[9rem] flex-1 text-xs font-semibold text-ink-muted">
                      {m.objective}
                      <select className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2 text-xs" name="objectiveId" required>
                        {approvedObjectives.map((objective) => <option key={objective.id} value={objective.id}>{objective.statement}</option>)}
                      </select>
                    </label>
                  )}
                  <PendingSubmitButton
                    className="press min-h-11 rounded-full bg-plant-600 px-4 text-xs font-semibold text-white hover:bg-plant-700 disabled:opacity-70"
                    pendingLabel={m.running}
                  >
                    {m.run}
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
