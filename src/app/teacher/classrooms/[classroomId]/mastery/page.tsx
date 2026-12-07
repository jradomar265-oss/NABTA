import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { teacherMastery } from "@/i18n/messages/teacher-mastery";
import { getI18n } from "@/i18n/server";
import { requireRole } from "@/lib/auth/require-role";
import {
  loadClassroomMastery,
  MASTERY_LABELS,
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
type MasteryMessages = Messages<typeof teacherMastery.en>;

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
  const { m, fmt, locale } = await getI18n(teacherMastery);
  const statusLabels = MASTERY_LABELS[locale];
  const t = m.mastery;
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
    .map((row) => ({ id: row.student_id, name: byStudentId.get(row.student_id) ?? cells.find((cell) => cell.studentId === row.student_id)?.studentName ?? m.student }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const lessonCells = lesson ? cells.filter((cell) => cell.lessonId === lesson.id) : [];
  const bankStatuses = await loadBankStatuses(supabase, lesson ? lesson.objectives.map((objective) => objective.id) : []);
  const cellFor = (studentId: string, objectiveId: string) => lessonCells.find((cell) => cell.studentId === studentId && cell.objectiveId === objectiveId);
  const gapsOf = (studentId: string) => lessonCells.filter((cell) => cell.studentId === studentId && cell.status === "gap").length;
  const objectiveLabel = (index: number) => fmt.fill(t.objective, { n: fmt.number(index + 1) });

  return (
    <section className="max-w-6xl">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href={`/teacher/classrooms/${classroomId}`}>
        <Icon name="arrow-left" size={16} />
        <span dir="auto">{classroom.name}</span>
      </Link>
      <h1 className="mt-1 text-3xl font-medium leading-tight text-ink sm:text-4xl">{t.title}</h1>
      <p className="mt-1 max-w-[68ch] text-base leading-7 text-ink-muted">
        {fmt.fill(t.intro, {
          min: fmt.number(MASTERY_POLICY.minAnswers),
          mastered: fmt.percentValue(MASTERY_POLICY.mastered),
          developing: fmt.percentValue(MASTERY_POLICY.developing),
          below: fmt.percentValue(MASTERY_POLICY.mastered - 1),
        })}
      </p>

      {!mastery.ok ? (
        <p className="mt-6 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{t.loadError}</p>
      ) : !lesson ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-6">
          <h2 className="t-section">{t.noAnswers}</h2>
          <p className="mt-1 max-w-[60ch] text-sm leading-6 text-ink-muted">
            {t.noAnswersBody}
          </p>
        </div>
      ) : (
        <>
          {lessons.length > 1 ? (
            <nav aria-label={t.lessonsNav} className="mt-6 flex flex-wrap gap-2">
              {lessons.map((item) => (
                <Link
                  aria-current={item.id === lesson.id ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ${item.id === lesson.id ? "bg-plant-600 text-white" : "border border-line bg-surface text-ink hover:bg-surface-muted"}`}
                  dir="auto"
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
              const bank = bankStatuses.get(objective.id) ?? "none";
              return (
                <li className="rounded-xl border border-line bg-surface p-4" key={objective.id}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{objectiveLabel(index)}</p>
                  <p className="mt-1 text-sm font-medium leading-6 text-ink" dir="auto">{objective.statement}</p>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-ink-soft">
                    <span>{fmt.rich(t.gap, { b: (chunk) => <span className="font-semibold text-danger-700">{chunk}</span> }, { n: fmt.number(summary.gap) })}</span>
                    <span>{fmt.rich(t.developing, { b: (chunk) => <span className="font-semibold text-gold-700">{chunk}</span> }, { n: fmt.number(summary.developing) })}</span>
                    <span>{fmt.rich(t.mastered, { b: (chunk) => <span className="font-semibold text-plant-700">{chunk}</span> }, { n: fmt.number(summary.mastered) })}</span>
                    {summary.insufficient ? <span>{fmt.fill(t.insufficient, { n: fmt.number(summary.insufficient) })}</span> : null}
                  </p>
                  {summary.commonMisconception ? (
                    <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                      {fmt.rich(
                        fmt.plural(t.commonMistake, summary.commonMisconception.students),
                        { b: (chunk) => <span className="font-semibold text-ink">{chunk}</span> },
                        { text: summary.commonMisconception.text },
                      )}
                    </p>
                  ) : null}
                  <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-ink-muted">{t.practiceBank}</span>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${BANK_STYLE[bank]}`}>
                      {t.bank[bank]}
                    </span>
                    <Link className="inline-flex min-h-11 items-center font-medium text-plant-700 underline-offset-4 hover:underline" href={`/teacher/banks/${objective.id}?from=${classroomId}`}>
                      {bankStatuses.has(objective.id) ? t.open : t.writeIt}
                    </Link>
                  </p>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <caption className="sr-only">{fmt.fill(t.caption, { lesson: lesson.title })}</caption>
              <thead>
                <tr className="border-b border-line">
                  <th className="sticky start-0 z-10 bg-surface px-4 py-3 text-start font-medium text-ink-muted" scope="col">{t.studentColumn}</th>
                  {lesson.objectives.map((objective, index) => (
                    <th className="px-3 py-3 text-start font-medium text-ink-muted" key={objective.id} scope="col" title={objective.statement}>
                      {objectiveLabel(index)}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-end font-medium text-ink-muted" scope="col">{t.gaps}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((student) => (
                  <tr key={student.id}>
                    <th className="sticky start-0 z-10 bg-surface px-4 py-3 text-start font-medium text-ink" dir="auto" scope="row">{student.name}</th>
                    {lesson.objectives.map((objective) => {
                      const cell = cellFor(student.id, objective.id);
                      return <td className="px-2 py-2" key={objective.id}>{cell ? <Cell cell={cell} fmt={fmt} labels={statusLabels} m={m} /> : <span className="block px-2 text-xs text-ink-muted">{t.notAnswered}</span>}</td>;
                    })}
                    <td className="px-4 py-3 text-end font-semibold tabular-nums text-ink">{gapsOf(student.id) ? fmt.number(gapsOf(student.id)) : t.none}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            {fmt.rich(t.footnote, {
              link: (chunk) => <Link className="text-plant-700 underline underline-offset-4" href={`/teacher/classrooms/${classroomId}/plans`}>{chunk}</Link>,
            })}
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
                <h2 className="t-section" id="needs">{t.needsTitle}</h2>
                <ul className="mt-3 grid gap-3 md:grid-cols-2">
                  {needs.map(({ student, gaps }) => (
                    <li className="rounded-xl border border-line bg-surface p-4" key={student.id}>
                      <p className="font-semibold text-ink" dir="auto">{student.name}</p>
                      <ul className="mt-2 space-y-2 text-sm leading-6 text-ink-soft">
                        {gaps.map(({ index, objective, cell }) => (
                          <li key={objective.id}>
                            <span className={`me-2 rounded px-1.5 py-0.5 text-xs font-semibold ${CELL[cell!.status]}`}>{statusLabels[cell!.status]}</span>
                            {fmt.fill(t.needLine, { n: fmt.number(index + 1), statement: objective.statement })}
                            {cell!.topMisconception ? <span className="block text-xs text-ink-muted">{fmt.fill(t.repeatedMistake, { text: cell!.topMisconception })}</span> : null}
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

function Cell({ cell, fmt, labels, m }: { cell: MasteryCell; fmt: Formatter; labels: Record<MasteryStatus, string>; m: MasteryMessages }) {
  const t = m.mastery;
  const values = { correct: fmt.number(cell.correct), answers: fmt.number(cell.answers) };
  const detail = cell.topMisconception ? fmt.fill(t.cellDetailMistake, { ...values, text: cell.topMisconception }) : fmt.fill(t.cellDetail, values);
  return (
    <span className={`block rounded-md px-2 py-1.5 ${CELL[cell.status]}`} title={detail}>
      <span className="block text-xs font-semibold">{labels[cell.status]}</span>
      <span className="block text-xs tabular-nums opacity-80">{fmt.fill(t.cellCount, values)}{cell.status !== "insufficient" ? ` · ${fmt.percent(cell.accuracy / 100, 2)}` : ""}</span>
      {cell.topMisconception ? <span className="mt-0.5 block text-xs leading-4 opacity-90">{t.repeatedMistakeShort}</span> : null}
    </span>
  );
}
