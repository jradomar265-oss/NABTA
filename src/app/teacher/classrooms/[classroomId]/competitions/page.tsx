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
import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { loadTeacherCompetitionsView, type TeacherCompetitionItem } from "@/lib/competitions/queries";
import type { CompetitionStatus } from "@/lib/competitions/contract";

export const dynamic = "force-dynamic";

type Params = Promise<{ classroomId: string }>;
type SearchParams = Promise<{ error?: string; notice?: string }>;

const NOTICES: Record<string, string> = {
  "competition-created": "Draft created. Review the settings, then publish.",
  "competition-updated": "Draft updated.",
  "competition-published": "Published. Students in this class can see it now.",
  "competition-closed": "Competition closed and results built.",
  "results-rebuilt": "Results recalculated as a new audited revision.",
  "results-unchanged": "Nothing changed in the source data, so results were left as they are.",
  "xp-awarded": "Competition awards created. XP is not spendable until you settle them.",
  "xp-settled": "Competition XP settled into student profiles.",
  "xp-already-settled": "Competition XP was already settled. Nothing was duplicated.",
  "marks-approved": "Marks approved for that student.",
};

const STATUS_STYLE: Record<CompetitionStatus, string> = {
  draft: "bg-[#fff7e6] text-[#8a5a13]",
  published: "bg-lime-50 text-forest-800",
  closed: "bg-mint-50 text-ink-soft",
};

function StatusChip({ status }: { status: CompetitionStatus }) {
  return (
    <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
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

function RewardFields({ item }: { item?: TeacherCompetitionItem }) {
  const competition = item?.competition;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="block text-[12.5px] font-bold text-ink-soft">
        Winner XP
        <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={competition?.xp_reward ?? 25} min={0} max={500} name="xpReward" type="number" />
      </label>
      <label className="block text-[12.5px] font-bold text-ink-soft">
        Participation XP
        <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={competition?.participation_xp ?? 5} min={0} max={500} name="participationXp" type="number" />
      </label>
      <label className="block text-[12.5px] font-bold text-ink-soft">
        Marks available
        <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={competition?.marks_reward ?? 10} max={100} min={0} name="marksReward" step="0.5" type="number" />
      </label>
      <label className="block text-[12.5px] font-bold text-ink-soft">
        Winners
        <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={competition?.winner_count ?? 3} max={50} min={1} name="winnerCount" type="number" />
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

  if (view.status === "unconfigured") {
    return (
      <section className="max-w-5xl">
        <h1 className="text-2xl font-extrabold">Competitions</h1>
        <p className="mt-3 rounded-2xl border border-line bg-white p-5 text-sm text-ink-muted">
          Supabase is not configured in this environment yet.
        </p>
      </section>
    );
  }

  if (view.status === "forbidden") {
    return (
      <section className="max-w-5xl">
        <h1 className="text-2xl font-extrabold">Competitions</h1>
        <p className="mt-3 rounded-2xl bg-[#fff1e9] p-5 text-sm text-[#9a4324]" role="alert">
          You do not have access to this classroom.
        </p>
        <Link className="nb-btn nb-btn-light mt-4" href="/teacher">Back to the studio</Link>
      </section>
    );
  }

  const { classroom, competitions, eligibleAssessments, students } = view;
  const notice = query.notice ? NOTICES[query.notice] : undefined;
  const missingAssessments = eligibleAssessments.length === 0;
  const nextRevisionHint = "Recalculating builds a new audited revision and requires every active award to be voided first.";

  return (
    <section className="max-w-5xl">
      <Link className="text-sm font-semibold text-forest-700 underline" href={`/teacher/classrooms/${classroomId}`}>
        ← Back to {classroom.name}
      </Link>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="t-micro">Class competitions</p>
          <h1 className="mt-1 text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em]">Competitions</h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-6 text-ink-muted">
            A competition is one published challenge from a lesson assigned to this class. Students submit through the normal
            challenge flow; XP and marks are awarded from the closed result snapshot only.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white px-4 py-3 text-right">
          <p className="t-micro">Students</p>
          <p className="text-xl font-extrabold tabular-nums">{students.length}</p>
        </div>
      </div>

      {query.error && (
        <p className="mt-4 rounded-2xl bg-[#fff1e9] px-4 py-3 text-sm text-[#9a4324]" role="alert">{query.error}</p>
      )}
      {notice && (
        <p className="mt-4 rounded-2xl bg-lime-50 px-4 py-3 text-sm font-semibold text-forest-800" role="status">{notice}</p>
      )}

      {/* Create */}
      <details className="mt-6 rounded-2xl border border-line bg-white" open={competitions.length === 0}>
        <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-5 py-3 text-sm font-extrabold text-forest-800">
          <span className="inline-flex items-center gap-2"><Icon name="layers" size={18} />New competition</span>
          <Icon className="text-ink-muted" name="chevron-right" size={18} />
        </summary>
        <div className="px-5 pb-5">
          {missingAssessments ? (
            <p className="rounded-xl border border-dashed border-line-strong p-4 text-[12.5px] leading-6 text-ink-muted">
              No eligible challenge yet. Publish a challenge on a lesson that is assigned to this class, then come back.
            </p>
          ) : (
            <form action={createCompetition} className="space-y-3">
              <input name="classroomId" type="hidden" value={classroomId} />
              <label className="block text-[12.5px] font-bold text-ink-soft">
                Published challenge
                <select className="nb-input mt-1 !min-h-10 !text-sm" name="assessmentId" required>
                  {eligibleAssessments.map((assessment) => (
                    <option key={assessment.id} value={assessment.id}>
                      {assessment.title} — {assessment.lesson_title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[12.5px] font-bold text-ink-soft">
                Competition title
                <input className="nb-input mt-1 !min-h-10 !text-sm" maxLength={160} minLength={3} name="title" placeholder="Ecosystem sprint" required />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[12.5px] font-bold text-ink-soft">
                  Opens
                  <input className="nb-input mt-1 !min-h-10 !text-sm" name="opensAt" required type="datetime-local" />
                </label>
                <label className="block text-[12.5px] font-bold text-ink-soft">
                  Closes
                  <input className="nb-input mt-1 !min-h-10 !text-sm" name="closesAt" required type="datetime-local" />
                </label>
              </div>
              <RewardFields />
              <button className="nb-btn nb-btn-lime" type="submit">Create draft</button>
            </form>
          )}
        </div>
      </details>

      {/* List */}
      <h2 className="mt-8 text-lg font-extrabold tracking-[-0.02em]">
        {competitions.length > 0 ? `${competitions.length} competition${competitions.length === 1 ? "" : "s"}` : "No competitions yet"}
      </h2>

      {competitions.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line-strong p-5 text-sm leading-6 text-ink-muted">
          Create the first competition above. A draft can be edited freely; publishing locks the settings.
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
              <li className="rounded-2xl border border-line bg-white p-5 shadow-soft" key={competition.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusChip status={competition.status} />
                      <span className="text-[11px] font-bold text-ink-muted">
                        up to {competition.xp_reward} XP · {competition.marks_reward} marks · top {competition.winner_count}
                      </span>
                    </div>
                    <h3 className="mt-1.5 truncate text-[17px] font-extrabold tracking-[-0.02em]">{competition.title}</h3>
                    <p className="mt-1 text-[12.5px] text-ink-muted">
                      {formatWhen(competition.opens_at)} → {formatWhen(competition.closes_at)}
                      {competition.early_closed_at ? " · closed early" : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {competition.status === "draft" && (
                      <form action={publishCompetition}>
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <button className="nb-btn nb-btn-dark !min-h-10" type="submit">Publish</button>
                      </form>
                    )}
                    {competition.status === "closed" && (
                      <span className="rounded-full bg-mint-50 px-3 py-1.5 text-[11px] font-bold text-ink-soft">
                        revision {competition.active_revision}
                      </span>
                    )}
                  </div>
                </div>

                {/* draft: edit */}
                {competition.status === "draft" && (
                  <details className="mt-4 rounded-xl border border-line">
                    <summary className="cursor-pointer px-3 py-3 text-[12.5px] font-extrabold text-forest-800">Edit draft settings</summary>
                    <div className="px-3 pb-3">
                      <form action={updateCompetitionDraft} className="space-y-3">
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <label className="block text-[12.5px] font-bold text-ink-soft">
                          Title
                          <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={competition.title} maxLength={160} name="title" required />
                        </label>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-[12.5px] font-bold text-ink-soft">
                            Opens
                            <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={toLocalInput(competition.opens_at)} name="opensAt" required type="datetime-local" />
                          </label>
                          <label className="block text-[12.5px] font-bold text-ink-soft">
                            Closes
                            <input className="nb-input mt-1 !min-h-10 !text-sm" defaultValue={toLocalInput(competition.closes_at)} name="closesAt" required type="datetime-local" />
                          </label>
                        </div>
                        <RewardFields item={item} />
                        <button className="nb-btn nb-btn-light" type="submit">Save draft</button>
                      </form>
                    </div>
                  </details>
                )}

                {/* published: close */}
                {competition.status === "published" && (
                  <form action={closeCompetition} className="mt-4 flex flex-wrap items-end gap-2 rounded-xl bg-mint-50/70 p-3">
                    <input name="classroomId" type="hidden" value={classroomId} />
                    <input name="competitionId" type="hidden" value={competition.id} />
                    <label className="min-w-0 flex-1 text-[12.5px] font-bold text-ink-soft">
                      Reason <span className="font-normal text-ink-muted">(required only for an early close, 10+ characters)</span>
                      <input className="nb-input mt-1 !min-h-10 !text-sm" maxLength={300} name="reason" placeholder="Lesson rescheduled by the school" />
                    </label>
                    <button className="nb-btn nb-btn-dark !min-h-10" type="submit">Close competition</button>
                  </form>
                )}

                {/* closed: results + awards */}
                {competition.status === "closed" && (
                  <div className="mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12.5px] font-extrabold text-forest-800">
                        Results · {results.length} participant{results.length === 1 ? "" : "s"}
                      </p>
                      <p className="text-[11px] font-bold text-ink-muted">
                        {rewardsUnlocked ? "Rewards unlocked" : "Rewards unlock at the scheduled closing time"}
                      </p>
                    </div>

                    {results.length === 0 ? (
                      <p className="mt-2 rounded-xl border border-dashed border-line-strong p-4 text-[12.5px] text-ink-muted">
                        No eligible submissions inside the competition window.
                      </p>
                    ) : (
                      <div className="mt-2 overflow-x-auto">
                        <table className="w-full min-w-[34rem] border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.08em] text-ink-muted">
                              <th className="py-2 pr-3 font-bold">#</th>
                              <th className="py-2 pr-3 font-bold">Student</th>
                              <th className="py-2 pr-3 font-bold">Score</th>
                              <th className="py-2 pr-3 font-bold">Marks</th>
                              <th className="py-2 font-bold">Approve</th>
                            </tr>
                          </thead>
                          <tbody>
                            {results.map((result) => {
                              const approved = marksByStudent.get(result.student_id);
                              return (
                                <tr className="border-b border-line/60 align-middle" key={result.student_id}>
                                  <td className="py-2 pr-3 tabular-nums text-ink-muted">{result.ord}</td>
                                  <td className="py-2 pr-3 font-semibold">
                                    {result.display_name}
                                    {result.is_winner && (
                                      <span className="ml-2 rounded-full bg-lime-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-forest-800">winner</span>
                                    )}
                                  </td>
                                  <td className="py-2 pr-3 tabular-nums text-ink-muted">
                                    {result.best_score}/{result.best_total} · {(result.best_pct * 100).toFixed(1)}%
                                  </td>
                                  <td className="py-2 pr-3 tabular-nums">
                                    {approved !== undefined ? <span className="font-bold text-forest-800">{approved}</span> : <span className="text-ink-muted">—</span>}
                                  </td>
                                  <td className="py-2">
                                    {approved === undefined ? (
                                      <form action={approveCompetitionMarks} className="flex items-center gap-1.5">
                                        <input name="classroomId" type="hidden" value={classroomId} />
                                        <input name="competitionId" type="hidden" value={competition.id} />
                                        <input name="studentId" type="hidden" value={result.student_id} />
                                        <input
                                          aria-label={`Marks for ${result.display_name}`}
                                          className="nb-input !min-h-9 !w-20 !px-2 !text-sm"
                                          defaultValue={competition.marks_reward}
                                          max={competition.marks_reward}
                                          min={0.5}
                                          name="amount"
                                          required
                                          step="0.5"
                                          type="number"
                                        />
                                        <button className="nb-btn nb-btn-light !min-h-9 !px-3 !text-[12px]" disabled={!rewardsUnlocked} type="submit">Approve</button>
                                      </form>
                                    ) : (
                                      <span className="text-[11px] font-bold text-ink-muted">approved</span>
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
                        <button className="nb-btn nb-btn-lime !min-h-10" disabled={!rewardsUnlocked || results.length === 0} type="submit">
                          Award competition XP
                        </button>
                      </form>
                      <form action={settleCompetitionXp}>
                        <input name="classroomId" type="hidden" value={classroomId} />
                        <input name="competitionId" type="hidden" value={competition.id} />
                        <button
                          className="nb-btn nb-btn-lime !min-h-10"
                          disabled={!rewardsUnlocked || pendingXpAwards === 0}
                          type="submit"
                        >
                          {pendingXpAwards > 0
                            ? `Settle ${pendingXpAwards} XP award${pendingXpAwards === 1 ? "" : "s"}`
                            : "XP settled"}
                        </button>
                      </form>
                      <details className="rounded-xl border border-line">
                        <summary className="cursor-pointer px-3 py-2.5 text-[12px] font-extrabold text-forest-800">Recalculate results</summary>
                        <form action={rebuildCompetitionResults} className="flex flex-wrap items-end gap-2 px-3 pb-3">
                          <input name="classroomId" type="hidden" value={classroomId} />
                          <input name="competitionId" type="hidden" value={competition.id} />
                          <label className="min-w-0 flex-1 text-[12px] font-bold text-ink-soft">
                            Reason <span className="font-normal text-ink-muted">(5+ characters)</span>
                            <input className="nb-input mt-1 !min-h-9 !text-sm" minLength={5} name="reason" required />
                          </label>
                          <button className="nb-btn nb-btn-light !min-h-9" type="submit">Recalculate</button>
                        </form>
                      </details>
                    </div>

                    {activeAwards.length > 0 && (
                      <div className="mt-3 rounded-xl bg-mint-50/70 p-3">
                        <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-forest-800">Awards</p>
                        <ul className="mt-1.5 flex flex-wrap gap-1.5">
                          {activeAwards.map((award) => (
                            <li className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-ink-soft" key={award.id}>
                              {award.kind === "xp_winner" ? "winner XP" : award.kind === "xp_participation" ? "participation XP" : "marks"} · {award.amount}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-[11px] leading-5 text-ink-muted">
                          {eligibleXpAwards.length > 0
                            ? `${settledXpAwards} settled · ${pendingXpAwards} pending. ${nextRevisionHint}`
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
