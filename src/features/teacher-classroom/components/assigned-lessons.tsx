import Link from "next/link";

import { generateChallenges } from "@/app/actions/assessments";
import { analyzeLesson } from "@/app/actions/lesson-objectives";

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
      <p className="mt-3 text-sm leading-6 text-ink-muted">
        No lesson is assigned to this class yet. Assign one from the studio to start the learning path.
      </p>
    );
  }

  return (
    <ul className="mt-2 divide-y divide-line">
      {lessons.map((lesson) => {
        const needsObjectives = lesson.approvedObjectives === 0;
        const returnTo = "/teacher/classrooms/" + classroomId;

        return (
          <li className="py-4" key={lesson.id}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="min-w-0">
                <p className="text-base font-medium text-ink">{lesson.title}</p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {lesson.totalObjectives === 0
                    ? "No objectives drafted yet"
                    : lesson.approvedObjectives + " of " + lesson.totalObjectives + " objectives approved"}
                  {", "}
                  {CHALLENGE_LABEL[lesson.challenge].toLowerCase()}
                </p>
              </div>

              {lesson.challenge === "draft" || lesson.challenge === "approved" || lesson.challenge === "published" ? (
                <Link
                  className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50"
                  href="/teacher#library"
                >
                  {lesson.challenge === "published" ? "Open lesson" : "Review draft"}
                </Link>
              ) : needsObjectives ? (
                <form action={analyzeLesson}>
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="returnTo" type="hidden" value={returnTo} />
                  <button
                    className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700"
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
                    className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700"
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
