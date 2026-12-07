import Link from "next/link";

import {
  approveCompetitionMarks,
  awardCompetitionXp,
  closeCompetition,
  createCompetition,
  publishCompetition,
  rebuildCompetitionResults,
  settleCompetitionXp,
  updateCompetitionDraft,
} from "@/app/actions/competitions";
import { Icon } from "@/components/ui/icon";
import type { Formatter } from "@/i18n/format";
import type { Messages } from "@/i18n/define";
import { teacherCompetitions } from "@/i18n/messages/teacher-competitions";
import { getI18n } from "@/i18n/server";
import { requireRole } from "@/lib/auth/require-role";
import { loadTeacherCompetitionsView, type TeacherCompetitionItem } from "@/lib/competitions/queries";
import type { CompetitionStatus } from "@/lib/competitions/contract";

export const dynamic = "force-dynamic";

type Params = Promise<{ classroomId: string }>;
type SearchParams = Promise<{ error?: string; notice?: string }>;

type T = Messages<typeof teacherCompetitions.en>;

const STATUS_STYLE: Record<CompetitionStatus, string> = {
  draft: "bg-gold-100 text-ink",
  published: "bg-forest-700 text-white",
  closed: "bg-mint-50 text-ink-soft",
};

function StatusChip({ status, label }: { status: CompetitionStatus; label: string }) {
  return (
    <span className={`inline-flex h-7 items-center rounded-full px-3 text-xs font-medium capitalize ${STATUS_STYLE[status]}`}>
      {label}
    </span>
  );
}

function formatWhen(fmt: Formatter, iso: string): string {
  return fmt.date(iso, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** datetime-local needs `YYYY-MM-DDTHH:mm` in the teacher's local zone. */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function RewardFields({ item, t }: { item?: TeacherCompetitionItem; t: T["fields"] }) {
  const competition = item?.competition;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="block text-sm text-ink-soft">
        {t.winnerXp}
        <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={competition?.xp_reward ?? 25} min={0} max={500} name="xpReward" type="number" />
      </label>
      <label className="block text-sm text-ink-soft">
        {t.participationXp}
        <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={competition?.participation_xp ?? 5} min={0} max={500} name="participationXp" type="number" />
      </label>
      <label className="block text-sm text-ink-soft">
        {t.marksAvailable}
        <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={competition?.marks_reward ?? 10} max={100} min={0} name="marksReward" step="0.5" type="number" />
      </label>
      <label className="block text-sm text-ink-soft">
        {t.winners}
        <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={competition?.winner_count ?? 3} max={50} min={1} name="winnerCount" type="number" />
      </label>
    </div>
  );
}

export default async function TeacherCompetitionsPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await requireRole("teacher");
  const { classroomId } = await params;
  const query = await searchParams;
  const view = await loadTeacherCompetitionsView(classroomId);
  const { m, fmt } = await getI18n(teacherCompetitions);

  if (view.status === "unconfigured") {
    return (
      <section className="max-w-5xl">
        <h1 className="text-2xl font-semibold">{m.title}</h1>
        <p className="mt-3 rounded-xl border border-line bg-surface p-5 text-sm text-ink-muted">
          {m.unconfigured}
        </p>
      </section>
    );
  }

  if (view.status === "forbidden") {
    return (
      <section className="max-w-5xl">
        <h1 className="text-2xl font-semibold">{m.title}</h1>
        <p className="mt-3 rounded-xl bg-danger-50 p-5 text-sm text-danger-700" role="alert">
          {m.forbidden}
        </p>
        <Link className="nb-btn nb-btn-light mt-4" href="/teacher">{m.backToStudio}</Link>
      </section>
    );
  }

  const { classroom, competitions, eligibleAssessments, students } = view;
  const notice = query.notice && Object.hasOwn(m.notices, query.notice) ? m.notices[query.notice as keyof T["notices"]] : undefined;
  const missingAssessments = eligibleAssessments.length === 0;
  const nextRevisionHint = m.results.revisionHint;

  return (
    <section className="max-w-5xl">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href={`/teacher/classrooms/${classroomId}`}>
        <Icon name="arrow-left" size={16} />
        <span dir="auto">{classroom.name}</span>
      </Link>
      <h1 className="mt-1 text-3xl font-medium leading-tight text-ink sm:text-4xl">{m.title}</h1>
      <p className="mt-1 max-w-[64ch] text-base leading-7 text-ink-muted">
        {fmt.plural(m.intro, students.length)}
      </p>

      {query.error && (
        <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{query.error}</p>
      )}
      {notice && (
        <p className="mt-4 rounded-xl bg-lime-50 px-4 py-3 text-sm font-semibold text-forest-800" role="status">{notice}</p>
      )}

      {/* Create */}
      <details className="mt-6 rounded-xl border border-line bg-surface" open={competitions.length === 0}>
        <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-5 py-3 text-base font-semibold text-ink">
          <span className="inline-flex items-center gap-2"><Icon name="layers" size={20} />{m.create.title}</span>
          <Icon className="text-ink-muted" name="chevron" size={20} />
        </summary>
        <div className="px-5 pb-5">
          {missingAssessments ? (
            <p className="rounded-xl border border-dashed border-line-strong p-4 text-xs leading-6 text-ink-muted">
              {m.create.noEligible}
            </p>
          ) : (
            <form action={createCompetition} className="space-y-3">
              <input name="classroomId" type="hidden" value={classroomId} />
              <label className="block text-sm text-ink-soft">
                {m.fields.publishedChallenge}
                <select className="nb-input mt-1 !min-h-11 !text-sm" name="assessmentId" required>
                  {eligibleAssessments.map((assessment) => (
                    <option key={assessment.id} value={assessment.id}>
                      {fmt.fill(m.create.assessmentOption, { assessment: assessment.title, lesson: assessment.lesson_title })}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm text-ink-soft">
                {m.fields.competitionTitle}
                <input className="nb-input mt-1 !min-h-11 !text-sm" maxLength={160} minLength={3} name="title" placeholder={m.fields.titlePlaceholder} required />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm text-ink-soft">
                  {m.fields.opens}
                  <input className="nb-input mt-1 !min-h-11 !text-sm" name="opensAt" required type="datetime-local" />
                </label>
                <label className="block text-sm text-ink-soft">
                  {m.fields.closes}
                  <input className="nb-input mt-1 !min-h-11 !text-sm" name="closesAt" required type="datetime-local" />
                </label>
              </div>
              <RewardFields t={m.fields} />
              <button className="nb-btn nb-btn-lime" type="submit">{m.create.submit}</button>
            </form>
          )}
        </div>
      </details>

      {/* List */}
      <h2 className="mt-8 text-lg font-semibold">
        {competitions.length > 0 ? fmt.plural(m.list.count, competitions.length) : m.list.none}
      </h2>

      {competitions.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line-strong p-5 text-sm leading-6 text-ink-muted">
          {m.list.empty}
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {competitions.map((item) => {
            const { competition, results, awards, rewardsUnlocked } = item;
            const activeAwards = awards;
            const marksByStudent = new Map(
              activeAwards.filter((award) => award.kind === "marks").map((award) => [award.student_id, award.amount]),
            );
            const eligibleXpAwards = activeAwards.filter(
              (award) =>
                award.settlement_eligible &&
                (award.kind === "xp_winner" || award.kind === "xp_participation"),
            );
            const settledXpAwards = eligibleXpAwards.filter((award) => award.settled).length;
            const pendingXpAwards = eligibleXpAwards.filter((award) => !award.settled).length;
            return (
              <li className="rounded-xl border border-line bg-surface p-5 sm:p-6" key={competition.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusChip label={m.status[competition.status]} status={competition.status} />
                      <span className="text-xs font-semibold text-ink-muted">
                        {fmt.fill(m.list.summary, { xp: fmt.number(competition.xp_reward), marks: fmt.number(competition.marks_reward), winners: fmt.number(competition.winner_count) })}
                      </span>
                    </div>
                    <h3 className="mt-2 text-balance text-2xl font-medium text-ink" dir="auto">{competition.title}</h3>
                    <p className="mt-1 text-sm text-ink-soft">
                      {fmt.fill(m.list.window, { opens: formatWhen(fmt, competition.opens_at), closes: formatWhen(fmt, competition.closes_at) })}
                      {competition.early_closed_at ? m.list.closedEarly : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {competition.status === "draft" && (
                      <form action={publishCompetition}>
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <button className="nb-btn nb-btn-dark !min-h-11" type="submit">{m.list.publish}</button>
                      </form>
                    )}
                    {competition.status === "closed" && (
                      <span className="rounded-full bg-mint-50 px-3 py-1.5 text-xs font-semibold text-ink-soft">
                        {fmt.fill(m.list.revision, { n: fmt.number(competition.active_revision) })}
                      </span>
                    )}
                  </div>
                </div>

                {/* draft: edit */}
                {competition.status === "draft" && (
                  <details className="mt-4 rounded-xl border border-line">
                    <summary className="cursor-pointer px-3 py-3 text-xs font-semibold text-forest-800">{m.list.editDraft}</summary>
                    <div className="px-3 pb-3">
                      <form action={updateCompetitionDraft} className="space-y-3">
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <label className="block text-sm text-ink-soft">
                          {m.fields.title}
                          <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={competition.title} maxLength={160} name="title" required />
                        </label>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-sm text-ink-soft">
                            {m.fields.opens}
                            <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={toLocalInput(competition.opens_at)} name="opensAt" required type="datetime-local" />
                          </label>
                          <label className="block text-sm text-ink-soft">
                            {m.fields.closes}
                            <input className="nb-input mt-1 !min-h-11 !text-sm" defaultValue={toLocalInput(competition.closes_at)} name="closesAt" required type="datetime-local" />
                          </label>
                        </div>
                        <RewardFields item={item} t={m.fields} />
                        <button className="nb-btn nb-btn-light" type="submit">{m.list.saveDraft}</button>
                      </form>
                    </div>
                  </details>
                )}

                {/* published: close */}
                {competition.status === "published" && (
                  <form action={closeCompetition} className="mt-4 flex flex-col gap-3 rounded-lg bg-canvas p-4 sm:flex-row sm:items-end">
                    <input name="classroomId" type="hidden" value={classroomId} />
                    <input name="competitionId" type="hidden" value={competition.id} />
                    <label className="min-w-0 flex-1 text-sm text-ink-soft">
                      {m.fields.reason} <span className="text-ink-muted">{m.fields.earlyReasonHint}</span>
                      <input className="nb-input mt-1 !min-h-11 !text-sm" maxLength={300} name="reason" placeholder={m.fields.earlyReasonPlaceholder} />
                    </label>
                    <button className="nb-btn nb-btn-dark !min-h-11" type="submit">{m.list.close}</button>
                  </form>
                )}

                {/* closed: results + awards */}
                {competition.status === "closed" && (
                  <div className="mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-forest-800">
                        {fmt.plural(m.results.heading, results.length)}
                      </p>
                      <p className="text-xs font-semibold text-ink-muted">
                        {rewardsUnlocked ? m.results.unlocked : m.results.locked}
                      </p>
                    </div>

                    {results.length === 0 ? (
                      <p className="mt-2 rounded-xl border border-dashed border-line-strong p-4 text-xs text-ink-muted">
                        {m.results.none}
                      </p>
                    ) : (
                      <div className="mt-2 overflow-x-auto">
                        <table className="w-full min-w-[34rem] border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-line text-start text-xs text-ink-muted">
                              <th className="py-2 pe-3 font-semibold">{m.results.rank}</th>
                              <th className="py-2 pe-3 font-semibold">{m.results.student}</th>
                              <th className="py-2 pe-3 font-semibold">{m.results.score}</th>
                              <th className="py-2 pe-3 font-semibold">{m.results.marks}</th>
                              <th className="py-2 font-semibold">{m.results.approve}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {results.map((result) => {
                              const approved = marksByStudent.get(result.student_id);
                              return (
                                <tr className="border-b border-line/60 align-middle" key={result.student_id}>
                                  <td className="py-2 pe-3 tabular-nums text-ink-muted">{fmt.number(result.ord)}</td>
                                  <td className="py-2 pe-3 font-semibold">
                                    {result.display_name}
                                    {result.is_winner && (
                                      <span className="ms-2 rounded-full bg-lime-50 px-2 py-0.5 text-xs font-semibold text-forest-800">{m.results.winner}</span>
                                    )}
                                  </td>
                                  <td className="py-2 pe-3 tabular-nums text-ink-muted">
                                    {fmt.fill(m.results.scoreValue, { score: fmt.number(result.best_score), total: fmt.number(result.best_total), percent: fmt.number(result.best_pct, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
                                  </td>
                                  <td className="py-2 pe-3 tabular-nums">
                                    {approved !== undefined ? <span className="font-semibold text-forest-800">{fmt.number(approved)}</span> : <span className="text-ink-muted">—</span>}
                                  </td>
                                  <td className="py-2">
                                    {approved === undefined ? (
                                      <form action={approveCompetitionMarks} className="flex items-center gap-1.5">
                                        <input name="classroomId" type="hidden" value={classroomId} />
                                        <input name="competitionId" type="hidden" value={competition.id} />
                                        <input name="studentId" type="hidden" value={result.student_id} />
                                        <input
                                          aria-label={fmt.fill(m.results.marksFor, { name: result.display_name })}
                                          className="nb-input !min-h-11 !w-20 !px-2 !text-sm"
                                          defaultValue={competition.marks_reward}
                                          max={competition.marks_reward}
                                          min={0.5}
                                          name="amount"
                                          required
                                          step="0.5"
                                          type="number"
                                        />
                                        <button className="nb-btn nb-btn-light !min-h-11 !px-3 !text-xs" disabled={!rewardsUnlocked} type="submit">{m.results.approve}</button>
                                      </form>
                                    ) : (
                                      <span className="text-xs font-semibold text-ink-muted">{m.results.approved}</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <form action={awardCompetitionXp}>
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <button className="nb-btn nb-btn-lime !min-h-11" disabled={!rewardsUnlocked || results.length === 0} type="submit">
                          {m.results.award}
                        </button>
                      </form>
                      <form action={settleCompetitionXp}>
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <button
                          className="nb-btn nb-btn-lime !min-h-11"
                          disabled={!rewardsUnlocked || pendingXpAwards === 0}
                          type="submit"
                        >
                          {pendingXpAwards > 0
                            ? fmt.plural(m.results.settle, pendingXpAwards)
                            : m.results.settled}
                        </button>
                      </form>
                      <details className="rounded-xl border border-line">
                        <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold text-forest-800">{m.results.recalculateTitle}</summary>
                        <form action={rebuildCompetitionResults} className="flex flex-wrap items-end gap-2 px-3 pb-3">
                          <input name="classroomId" type="hidden" value={classroomId} />
                          <input name="competitionId" type="hidden" value={competition.id} />
                          <label className="min-w-0 flex-1 text-xs font-semibold text-ink-soft">
                            {m.fields.reason} <span className="font-normal text-ink-muted">{m.fields.rebuildReasonHint}</span>
                            <input className="nb-input mt-1 !min-h-11 !text-sm" minLength={5} name="reason" required />
                          </label>
                          <button className="nb-btn nb-btn-light !min-h-11" type="submit">{m.results.recalculate}</button>
                        </form>
                      </details>
                    </div>

                    {activeAwards.length > 0 && (
                      <div className="mt-3 rounded-lg bg-canvas p-4">
                        <p className="text-xs font-semibold text-forest-800">{m.results.awards}</p>
                        <ul className="mt-1.5 flex flex-wrap gap-1.5">
                          {activeAwards.map((award) => (
                            <li className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-soft" key={award.id}>
                              {m.results.awardKind[award.kind]} · {fmt.number(award.amount)}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-xs leading-5 text-ink-muted">
                          {eligibleXpAwards.length > 0
                            ? fmt.fill(m.results.settlement, { settled: fmt.number(settledXpAwards), pending: fmt.number(pendingXpAwards), hint: nextRevisionHint })
                            : nextRevisionHint}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
