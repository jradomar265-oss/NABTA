import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import Link from "next/link";

import { generateChallenges } from "@/app/actions/assessments";
import { analyzeLesson } from "@/app/actions/lesson-objectives";
import { getI18n } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";

export type AssignedLesson = {
  id: string;
  title: string;
  approvedObjectives: number;
  totalObjectives: number;
  challenge: "none" | "draft" | "approved" | "published";
};

/**
 * One card per assigned lesson. Which action is offered depends on the lesson's own
 * state, and the two generation actions reuse the existing server actions unchanged.
 */
export async function AssignedLessons({
  classroomId,
  lessons,
}: {
  classroomId: string;
  lessons: AssignedLesson[];
}) {
  const { m, fmt } = await getI18n(teacherClassroom);
  const t = m.lessons;

  if (lessons.length === 0) {
    return (
      <p className="mt-3 text-sm leading-6 text-ink-muted">
        {t.empty}
      </p>
    );
  }

  return (
    <ul className="mt-2 divide-y divide-line">
      {lessons.map((lesson) => {
        const needsObjectives = lesson.approvedObjectives === 0;
        // Drafted objectives wait for the teacher's review; analysing again would delete them.
        const draftsWaiting = needsObjectives && lesson.totalObjectives > 0;
        const returnTo = "/teacher/classrooms/" + classroomId;
        const objectives = lesson.totalObjectives === 0
          ? t.noObjectives
          : fmt.plural(t.approvedObjectives, lesson.totalObjectives, { approved: fmt.number(lesson.approvedObjectives) });

        return (
          <li className="py-4" key={lesson.id}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="min-w-0">
                <p className="text-base font-medium text-ink" dir="auto">{lesson.title}</p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {fmt.fill(t.line, { objectives, challenge: t.challenge[lesson.challenge] })}
                </p>
              </div>

              {draftsWaiting ? (
                <Link
                  className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50"
                  href="/teacher#library"
                >
                  {t.reviewDraft}
                </Link>
              ) : lesson.challenge === "draft" || lesson.challenge === "approved" || lesson.challenge === "published" ? (
                <Link
                  className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50"
                  href="/teacher#library"
                >
                  {lesson.challenge === "published" ? t.openLesson : t.reviewDraft}
                </Link>
              ) : needsObjectives ? (
                <form action={analyzeLesson}>
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="returnTo" type="hidden" value={returnTo} />
                  <PendingSubmitButton className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700">
                    {t.draftObjectives}
                  </PendingSubmitButton>
                </form>
              ) : (
                <form action={generateChallenges}>
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="returnTo" type="hidden" value={returnTo} />
                  <PendingSubmitButton className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700">
                    {t.draftChallenges}
                  </PendingSubmitButton>
                </form>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
