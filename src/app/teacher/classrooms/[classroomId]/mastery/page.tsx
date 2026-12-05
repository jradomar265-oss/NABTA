import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { requireRole } from "@/lib/auth/require-role";
import {
  loadClassroomMastery,
  MASTERY_LABEL,
  MASTERY_POLICY,
  masteryLessons,
  objectiveSummary,
  type MasteryCell,
  type MasteryStatus,
} from "@/lib/learning/mastery";
import { loadBankStatuses } from "@/lib/learning/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import { taughtClasses } from "@/lib/teacher/taught-classes";

export const dynamic = "force-dynamic";

type Params = Promise<{ classroomId: string }>;
type SearchParams = Promise<{ lesson?: string }>;

const BANK_LABEL = { approved: "Approved", draft: "Draft", none: "Not written" } as const;
const BANK_STYLE = { approved: "bg-plant-100 text-plant-700", draft: "bg-gold-100 text-gold-700", none: "bg-surface-muted text-ink-muted" } as const;

const CELL: Record<MasteryStatus, string> = {
  mastered: "bg-plant-100 text-plant-700",
  developing: "bg-gold-100 text-gold-700",
  gap: "bg-danger-700/10 text-danger-700",
  insufficient: "bg-surface-muted text-ink-muted",
};

/** Each student against each objective of one lesson: where every student stands, from their own answers. */
export default async function ClassroomMasteryPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("teacher");
  const { classroomId } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id, name")
    .eq("id", classroomId)
    .or(await taughtClasses(supabase, user.id))
    .maybeSingle();
  if (!classroom) notFound();

  const [mastery, names, { data: memberRows }] = await Promise.all([
    loadClassroomMastery(supabase, classroomId),
    loadClassroomStudentNames(supabase, [classroomId]),
    supabase.from("classroom_memberships").select("student_id").eq("classroom_id", classroomId),
  ]);
  const cells = mastery.ok ? mastery.cells : [];
  const lessons = masteryLessons(cells);
  const lesson = lessons.find((item) => item.id === query.lesson) ?? lessons[0] ?? null;
  const byStudentId = names.ok ? names.byStudentId : new Map<string, string>();
  const students = ((memberRows ?? []) as { student_id: string }[])
    .map((row) => ({ id: row.student_id, name: byStudentId.get(row.student_id) ?? cells.find((cell) => cell.studentId === row.student_id)?.studentName ?? "Student" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const lessonCells = lesson ? cells.filter((cell) => cell.lessonId === lesson.id) : [];
  const bankStatuses = await loadBankStatuses(supabase, lesson ? lesson.objectives.map((objective) => objective.id) : []);
  const cellFor = (studentId: string, objectiveId: string) => lessonCells.find((cell) => cell.studentId === studentId && cell.objectiveId === objectiveId);
  const gapsOf = (studentId: string) => lessonCells.filter((cell) => cell.studentId === studentId && cell.status === "gap").length;

  return (
    <section className="max-w-6xl">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href={`/teacher/classrooms/${classroomId}`}>
        <Icon name="arrow-left" size={16} />
        {classroom.name}
      </Link>
      <h1 className="mt-1 text-3xl font-medium leading-tight text-ink sm:text-4xl">Mastery map</h1>
      <p className="mt-1 max-w-[68ch] text-base leading-7 text-ink-muted">
        Where each student stands on each objective, from their own answers. It needs {MASTERY_POLICY.minAnswers} answers on an objective before it says anything:
        {" "}{MASTERY_POLICY.mastered}% or more is mastered, {MASTERY_POLICY.developing}% to {MASTERY_POLICY.mastered - 1}% is developing, below {MASTERY_POLICY.developing}% is a gap.
      </p>

      {!mastery.ok ? (
        <p className="mt-6 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">The mastery map could not be loaded. Try again in a moment.</p>
      ) : !lesson ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-6">
          <h2 className="t-section">No answers yet</h2>
          <p className="mt-1 max-w-[60ch] text-sm leading-6 text-ink-muted">
            Publish a lesson&apos;s challenge to this class. Once students answer it, each student&apos;s strengths and gaps appear here.
          </p>
        </div>
      ) : (
        <>
          {lessons.length > 1 ? (
            <nav aria-label="Lessons" className="mt-6 flex flex-wrap gap-2">
              {lessons.map((item) => (
                <Link
                  aria-current={item.id === lesson.id ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ${item.id === lesson.id ? "bg-plant-600 text-white" : "border border-line bg-surface text-ink hover:bg-surface-muted"}`}
                  href={`/teacher/classrooms/${classroomId}/mastery?lesson=${item.id}`}
                  key={item.id}
                >
                  {item.title}
                </Link>
              ))}
            </nav>
          ) : null}

          <ol className="mt-6 grid gap-3 md:grid-cols-2">
            {lesson.objectives.map((objective, index) => {
              const summary = objectiveSummary(lessonCells, objective.id);
              return (
                <li className="rounded-xl border border-line bg-surface p-4" key={objective.id}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Objective {index + 1}</p>
                  <p className="mt-1 text-sm font-medium leading-6 text-ink">{objective.statement}</p>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-ink-soft">
                    <span><span className="font-semibold text-danger-700">{summary.gap}</span> gap</span>
                    <span><span className="font-semibold text-gold-700">{summary.developing}</span> developing</span>
                    <span><span className="font-semibold text-plant-700">{summary.mastered}</span> mastered</span>
                    {summary.insufficient ? <span>{summary.insufficient} not enough answers</span> : null}
                  </p>
                  {summary.commonMisconception ? (
                    <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                      <span className="font-semibold text-ink">Common mistake</span> ({summary.commonMisconception.students} student{summary.commonMisconception.students === 1 ? "" : "s"}): {summary.commonMisconception.text}
                    </p>
                  ) : null}
                  <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-ink-muted">Practice bank:</span>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${BANK_STYLE[bankStatuses.get(objective.id) ?? "none"]}`}>
                      {BANK_LABEL[bankStatuses.get(objective.id) ?? "none"]}
                    </span>
                    <Link className="inline-flex min-h-11 items-center font-medium text-plant-700 underline-offset-4 hover:underline" href={`/teacher/banks/${objective.id}?from=${classroomId}`}>
                      {bankStatuses.has(objective.id) ? "Open" : "Write it"}
                    </Link>
                  </p>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <caption className="sr-only">Mastery of each objective in {lesson.title}, by student</caption>
              <thead>
                <tr className="border-b border-line">
                  <th className="sticky start-0 z-10 bg-surface px-4 py-3 text-start font-medium text-ink-muted" scope="col">Student</th>
                  {lesson.objectives.map((objective, index) => (
                    <th className="px-3 py-3 text-start font-medium text-ink-muted" key={objective.id} scope="col" title={objective.statement}>
                      Objective {index + 1}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-end font-medium text-ink-muted" scope="col">Gaps</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((student) => (
                  <tr key={student.id}>
                    <th className="sticky start-0 z-10 bg-surface px-4 py-3 text-start font-medium text-ink" scope="row">{student.name}</th>
                    {lesson.objectives.map((objective) => {
                      const cell = cellFor(student.id, objective.id);
                      return <td className="px-2 py-2" key={objective.id}>{cell ? <Cell cell={cell} /> : <span className="block px-2 text-xs text-ink-muted">Not answered</span>}</td>;
                    })}
                    <td className="px-4 py-3 text-end font-semibold tabular-nums text-ink">{gapsOf(student.id) || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            This describes answers to these questions, not a student&apos;s ability. A gap is where a student needs another way in, and their{" "}
            <Link className="text-plant-700 underline underline-offset-4" href={`/teacher/classrooms/${classroomId}/plans`}>individual plan</Link> starts there.
          </p>

          {(() => {
            const needs = students
              .map((student) => ({
                student,
                gaps: lesson.objectives
                  .map((objective, index) => ({ index, objective, cell: cellFor(student.id, objective.id) }))
                  .filter((item) => item.cell && (item.cell.status === "gap" || item.cell.status === "developing")),
              }))
              .filter((item) => item.gaps.length > 0);
            if (needs.length === 0) return null;
            return (
              <section aria-labelledby="needs" className="mt-8">
                <h2 className="t-section" id="needs">What each student needs</h2>
                <ul className="mt-3 grid gap-3 md:grid-cols-2">
                  {needs.map(({ student, gaps }) => (
                    <li className="rounded-xl border border-line bg-surface p-4" key={student.id}>
                      <p className="font-semibold text-ink">{student.name}</p>
                      <ul className="mt-2 space-y-2 text-sm leading-6 text-ink-soft">
                        {gaps.map(({ index, objective, cell }) => (
                          <li key={objective.id}>
                            <span className={`me-2 rounded px-1.5 py-0.5 text-xs font-semibold ${CELL[cell!.status]}`}>{MASTERY_LABEL[cell!.status]}</span>
                            Objective {index + 1}: {objective.statement}
                            {cell!.topMisconception ? <span className="block text-xs text-ink-muted">Repeated mistake: {cell!.topMisconception}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })()}
        </>
      )}
    </section>
  );
}

function Cell({ cell }: { cell: MasteryCell }) {
  const detail = `${cell.correct} of ${cell.answers} correct${cell.topMisconception ? `. Repeated mistake: ${cell.topMisconception}` : ""}`;
  return (
    <span className={`block rounded-md px-2 py-1.5 ${CELL[cell.status]}`} title={detail}>
      <span className="block text-xs font-semibold">{MASTERY_LABEL[cell.status]}</span>
      <span className="block text-xs tabular-nums opacity-80">{cell.correct}/{cell.answers}{cell.status !== "insufficient" ? ` · ${cell.accuracy}%` : ""}</span>
      {cell.topMisconception ? <span className="mt-0.5 block text-xs leading-4 opacity-90">Repeated mistake</span> : null}
    </span>
  );
}
