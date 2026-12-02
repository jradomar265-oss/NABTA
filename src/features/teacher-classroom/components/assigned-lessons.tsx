import Link from "next/link";

import { generateChallenges } from "@/app/actions/assessments";
import { analyzeLesson } from "@/app/actions/lesson-objectives";
import { Icon } from "@/components/ui/icon";

export type AssignedLesson = {
  id: string;
  title: string;
  approvedObjectives: number;
  totalObjectives: number;
  challenge: "none" | "draft" | "approved" | "published";
};

const CHALLENGE_LABEL: Record<AssignedLesson["challenge"], string> = {
  none: "No challenge yet",
  draft: "Challenge is a draft",
  approved: "Challenge approved, not published",
  published: "Challenge published",
};

/**
 * One card per assigned lesson. Which action is offered depends on the lesson's own
 * state, and the two generation actions reuse the existing server actions unchanged.
 */
export function AssignedLessons({
  classroomId,
  lessons,
}: {
  classroomId: string;
  lessons: AssignedLesson[];
}) {
  if (lessons.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-ink-muted">
        No lesson is assigned to this class yet. Assign one from the studio to start the learning path.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {lessons.map((lesson) => {
        const needsObjectives = lesson.approvedObjectives === 0;
        const returnTo = "/teacher/classrooms/" + classroomId;

        return (
          <li className="rounded-xl border border-line bg-surface p-4" key={lesson.id}>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-ink">{lesson.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {lesson.totalObjectives === 0
                    ? "No objectives drafted yet"
                    : lesson.approvedObjectives + " of " + lesson.totalObjectives + " objectives approved"}
                  {" · "}
                  {CHALLENGE_LABEL[lesson.challenge]}
                </p>
              </div>

              {lesson.challenge === "draft" || lesson.challenge === "approved" || lesson.challenge === "published" ? (
                <Link
                  className="press inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[12px] font-bold text-ink-soft hover:bg-mint-50"
                  href="/teacher#library"
                >
                  {lesson.challenge === "published" ? "View in studio" : "Review draft"}
                  <Icon name="arrow-right" size={16} />
                </Link>
              ) : needsObjectives ? (
                <form action={analyzeLesson}>
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="returnTo" type="hidden" value={returnTo} />
                  <button
                    className="press inline-flex min-h-11 items-center rounded-lg bg-lime-500 px-3.5 text-[12px] font-bold text-forest-900 hover:bg-lime-600"
                    type="submit"
                  >
                    Draft objectives
                  </button>
                </form>
              ) : (
                <form action={generateChallenges}>
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="returnTo" type="hidden" value={returnTo} />
                  <button
                    className="press inline-flex min-h-11 items-center rounded-lg bg-lime-500 px-3.5 text-[12px] font-bold text-forest-900 hover:bg-lime-600"
                    type="submit"
                  >
                    Draft challenges
                  </button>
                </form>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
