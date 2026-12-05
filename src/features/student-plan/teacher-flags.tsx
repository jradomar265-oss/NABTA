import Link from "next/link";

import { resolvePlanStep } from "@/app/actions/plans";
import { buttonClasses } from "@/components/ui";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import type { TeacherFlag } from "@/lib/learning/plans";

const sinceDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Objectives students could not master in two checks, waiting for their teacher. Oldest first. */
export function TeacherFlags({ flags, nameOf }: { flags: TeacherFlag[]; nameOf: (studentId: string) => string }) {
  if (flags.length === 0) return null;
  const students = new Set(flags.map((flag) => flag.studentId)).size;
  return (
    <section aria-labelledby="flags-title" className="mt-6 rounded-2xl border border-danger-500/40 border-s-4 border-s-danger-500 bg-surface p-5 sm:p-6" id="flags">
      <h2 className="text-lg font-semibold text-danger-700" id="flags-title">Waiting for you</h2>
      <p className="mt-1 max-w-[68ch] text-sm leading-6 text-ink-soft">
        {students} student{students === 1 ? "" : "s"} missed both mastery checks on {flags.length === 1 ? "an objective" : `${flags.length} objectives`} in
        their own plan. Go through it with them, then mark it here. If they have another objective waiting, it starts then.
      </p>
      <ul className="mt-4 divide-y divide-line">
        {flags.map((flag) => (
          <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={flag.stepId}>
            <div className="min-w-0 flex-1 basis-72">
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="text-base font-semibold text-ink">{nameOf(flag.studentId)}</span>
                <span className="text-ink-muted">{flag.classroomName}</span>
              </p>
              <p className="mt-1 text-sm leading-6 text-ink">{flag.objectiveStatement}</p>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-ink-muted">
                {flag.lessonTitle ? <span>{flag.lessonTitle}</span> : null}
                <span>Practice: {flag.practiceRight} of {flag.practiceAnswers} right</span>
                {flag.flaggedAt ? <span>waiting since {sinceDate(flag.flaggedAt)}</span> : null}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link className={buttonClasses("ghost", "sm")} href={`/teacher/classrooms/${flag.classroomId}/plans`}>Open the plans</Link>
              <form action={resolvePlanStep}>
                <input name="stepId" type="hidden" value={flag.stepId} />
                <input name="classroomId" type="hidden" value={flag.classroomId} />
                <input name="returnTo" type="hidden" value="overview" />
                <PendingSubmitButton className={buttonClasses("secondary", "sm")} pendingLabel="Saving…">
                  We went through it
                </PendingSubmitButton>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
