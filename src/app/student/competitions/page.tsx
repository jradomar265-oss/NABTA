import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadStudentCompetitionsView, type StudentCompetitionItem } from "@/lib/competitions/queries";
import type { CompetitionRow } from "@/lib/competitions/contract";

export const dynamic = "force-dynamic";

type Phase = "upcoming" | "open" | "awaiting" | "completed";

const PHASE_STYLE: Record<Phase, { chip: string; label: string }> = {
  upcoming: { chip: "bg-sky text-forest-800", label: "Upcoming" },
  open: { chip: "bg-lime-soft text-forest-800", label: "Open now" },
  awaiting: { chip: "bg-[#fff7e6] text-[#8a5a13]", label: "Awaiting results" },
  completed: { chip: "bg-mint text-ink-soft", label: "Completed" },
};

/**
 * Authoritative phase comes from the database status plus the stored window.
 * Nothing here is derived from client input.
 */
function phaseOf(competition: CompetitionRow, now: number): Phase {
  if (competition.status === "closed") return "completed";
  const opens = new Date(competition.opens_at).getTime();
  const closes = new Date(competition.closes_at).getTime();
  if (now < opens) return "upcoming";
  if (now < closes) return "open";
  return "awaiting";
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDeadline(iso: string, now: number): string {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60000);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);
  const span = minutes < 60 ? `${minutes} min` : hours < 36 ? `${hours} h` : `${days} days`;
  return diff >= 0 ? `in ${span}` : `${span} ago`;
}

function awardLabel(kind: string): string {
  if (kind === "xp_winner") return "Winner XP";
  if (kind === "xp_participation") return "Participation XP";
  return "Marks";
}

type OwnSubmission = { assessment_id: string; score: number; total: number; submitted_at: string };

function YourStatus({
  item,
  ownSubmission,
}: {
  item: StudentCompetitionItem;
  ownSubmission: OwnSubmission | undefined;
}) {
  const { competition, result, awards } = item;

  const rows: Array<{ label: string; value: string; tone?: "good" | "muted" }> = [];

  if (ownSubmission) {
    rows.push({
      label: "Your submission",
      value: `${ownSubmission.score} / ${ownSubmission.total} correct · ${formatWhen(ownSubmission.submitted_at)}`,
    });
  } else if (competition.status === "published") {
    rows.push({ label: "Your submission", value: "Not submitted yet", tone: "muted" });
  }

  if (result) {
    const pct = (result.best_pct * 100).toFixed(0);
    rows.push({
      label: "Your result",
      value: `${result.is_winner ? "Winner" : `Rank ${result.ord}`} · ${result.best_score}/${result.best_total} · ${pct}%`,
      tone: result.is_winner ? "good" : undefined,
    });
  } else if (competition.status === "closed") {
    rows.push({ label: "Your result", value: "You were not in this round's results", tone: "muted" });
  }

  const xpAwards = awards.filter(
    (award) => award.kind === "xp_winner" || award.kind === "xp_participation",
  );
  const eligibleXpAwards = xpAwards.filter((award) => award.settlement_eligible);
  const settledXp = eligibleXpAwards
    .filter((award) => award.settled)
    .reduce((sum, award) => sum + Number(award.amount), 0);
  const pendingXp = eligibleXpAwards
    .filter((award) => !award.settled)
    .reduce((sum, award) => sum + Number(award.amount), 0);
  const legacyXp = xpAwards
    .filter((award) => !award.settlement_eligible)
    .reduce((sum, award) => sum + Number(award.amount), 0);
  const marks = awards.filter((award) => award.kind === "marks").reduce((sum, award) => sum + Number(award.amount), 0);

  if (awards.length > 0) {
    rows.push({
      label: "Your rewards",
      value: [
        settledXp > 0 ? `+${settledXp} XP settled` : null,
        pendingXp > 0 ? `${pendingXp} XP pending settlement` : null,
        legacyXp > 0 ? `${legacyXp} legacy competition points` : null,
        marks > 0 ? `${marks} marks` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      tone: "good",
    });
  } else if (competition.status === "closed") {
    rows.push({ label: "Your rewards", value: "Not awarded yet", tone: "muted" });
  }

  if (rows.length === 0) return null;

  return (
    <dl className="mt-4 grid gap-1.5 rounded-xl bg-mint-50/70 p-3.5">
      {rows.map((row) => (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5" key={row.label}>
          <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">{row.label}</dt>
          <dd
            className={
              row.tone === "good"
                ? "text-[12.5px] font-extrabold text-forest-800"
                : row.tone === "muted"
                  ? "text-[12.5px] font-semibold text-ink-muted"
                  : "text-[12.5px] font-bold text-ink-soft"
            }
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default async function StudentCompetitionsPage() {
  const profile = await requireRole("student");
  const view = await loadStudentCompetitionsView();

  if (view.status === "unconfigured") {
    return (
      <section>
        <h1 className="s-title">Competitions</h1>
        <p className="mt-3 nb-card p-5 text-sm text-ink-muted">Competitions are not connected in this environment yet.</p>
      </section>
    );
  }

  // The student's own submissions are read with the user-scoped client: RLS restricts
  // the rows to `student_id = auth.uid()`, so no other student's attempt can appear.
  // This only labels the card with the student's own entry state; it is never used to
  // compute a result, rank, mark or XP value (those come from the database snapshot).
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const assessmentIds = view.competitions.map((item) => item.competition.assessment_id);
  const submissionRows =
    supabase && user && assessmentIds.length > 0
      ? (
          await supabase
            .from("submissions")
            .select("assessment_id, score, total, submitted_at")
            .eq("student_id", user.id)
            .in("assessment_id", assessmentIds)
            .order("submitted_at", { ascending: false })
        ).data
      : null;
  const ownByAssessment = new Map<string, OwnSubmission>();
  for (const row of (submissionRows ?? []) as OwnSubmission[]) {
    if (!ownByAssessment.has(row.assessment_id)) ownByAssessment.set(row.assessment_id, row);
  }

  // Request-time clock read: this is a dynamic server component, and `now` is a
  // single snapshot used only to label a competition as upcoming/open/awaiting/closed.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const ranked = [...view.competitions].sort((left, right) => {
    const order: Record<Phase, number> = { open: 0, upcoming: 1, awaiting: 2, completed: 3 };
    const phaseDiff = order[phaseOf(left.competition, now)] - order[phaseOf(right.competition, now)];
    if (phaseDiff !== 0) return phaseDiff;
    return new Date(left.competition.closes_at).getTime() - new Date(right.competition.closes_at).getTime();
  });

  const openCount = ranked.filter((item) => phaseOf(item.competition, now) === "open").length;

  return (
    <section>
      <p className="t-micro text-forest-700">Class competitions</p>
      <h1 className="s-title mt-1">Competitions</h1>
      <p className="mt-2 max-w-xl text-[13px] leading-6 text-ink-muted">
        Short, timed challenges from lessons your class is learning. Submit through the challenge like usual — your best
        attempt inside the window counts, and results appear once your teacher closes the round.
      </p>

      {ranked.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-lime-soft px-3 text-[12px] font-extrabold text-forest-800">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-lime-500" />
            {openCount} open now
          </span>
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-[12px] font-bold text-ink-soft">
            {ranked.length} total
          </span>
        </div>
      )}

      {ranked.length === 0 ? (
        <div className="nb-card mt-5 p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mint text-forest-800">
              <Icon name="award" size={20} />
            </span>
            <div>
              <p className="text-[15px] font-extrabold">No competitions yet</p>
              <p className="mt-1 text-[12.5px] leading-6 text-ink-muted">
                When your teacher opens a competition for one of your classes, it shows up here with its deadline and
                your own result. Your challenges and XP keep counting as normal in the meantime.
              </p>
              <p className="mt-3 text-[12px] font-semibold text-ink-soft">
                Classes you are in: {view.classrooms.length > 0 ? view.classrooms.map((room) => room.name).join(", ") : "none yet"}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <ul className="mt-5 grid gap-3">
          {ranked.map((item) => {
            const { competition, classroomName, awards } = item;
            const phase = phaseOf(competition, now);
            const style = PHASE_STYLE[phase];
            const ownSubmission = ownByAssessment.get(competition.assessment_id);

            return (
              <li className="nb-card p-5" key={competition.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] ${style.chip}`}>
                        {style.label}
                      </span>
                      <span className="text-[11px] font-bold text-ink-muted">{classroomName}</span>
                    </div>
                    <h2 className="mt-1.5 truncate text-[17px] font-extrabold tracking-[-0.02em]">{competition.title}</h2>
                  </div>
                  <div className="text-right">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                      {phase === "upcoming" ? "Opens" : phase === "completed" ? "Closed" : "Closes"}
                    </p>
                    <p className="text-[12.5px] font-extrabold text-forest-800">
                      {formatWhen(phase === "upcoming" ? competition.opens_at : competition.closes_at)}
                    </p>
                    <p className="text-[11px] font-semibold text-ink-muted">
                      {phase === "open"
                        ? formatDeadline(competition.closes_at, now)
                        : phase === "upcoming"
                          ? formatDeadline(competition.opens_at, now)
                          : phase === "completed"
                            ? `scored ${competition.closed_at ? formatDeadline(competition.closed_at, now) : ""}`.trim()
                            : "waiting for your teacher to close it"}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {competition.xp_reward > 0 && (
                    <span className="inline-flex min-h-8 items-center rounded-full border border-line bg-white px-2.5 text-[11px] font-bold text-ink-soft">
                      Winner +{competition.xp_reward} XP
                    </span>
                  )}
                  {competition.participation_xp > 0 && (
                    <span className="inline-flex min-h-8 items-center rounded-full border border-line bg-white px-2.5 text-[11px] font-bold text-ink-soft">
                      Taking part +{competition.participation_xp} XP
                    </span>
                  )}
                  {Number(competition.marks_reward) > 0 && (
                    <span className="inline-flex min-h-8 items-center rounded-full border border-line bg-white px-2.5 text-[11px] font-bold text-ink-soft">
                      Up to {Number(competition.marks_reward)} marks
                    </span>
                  )}
                  <span className="inline-flex min-h-8 items-center rounded-full border border-line bg-white px-2.5 text-[11px] font-bold text-ink-soft">
                    Top {competition.winner_count}
                  </span>
                </div>

                <YourStatus item={item} ownSubmission={ownSubmission} />

                {phase === "open" && (
                  <p className="mt-3 text-[11.5px] leading-5 text-ink-muted">
                    {ownSubmission
                      ? "Submitted. A better attempt inside the window can still improve your best score."
                      : "Open your lesson and submit the challenge before the deadline to be part of this round."}
                  </p>
                )}
                {phase === "awaiting" && (
                  <p className="mt-3 text-[11.5px] leading-5 text-ink-muted">
                    The window is closed and your teacher has not closed the competition yet. Results and rewards appear
                    right after that.
                  </p>
                )}
                {phase === "completed" && awards.length > 0 && (
                  <p className="mt-3 text-[11.5px] leading-5 text-ink-muted">
                    Rewards: {awards.map((award) => `${awardLabel(award.kind)} ${Number(award.amount)}${award.settlement_eligible ? (award.settled ? " (settled)" : " (pending settlement)") : " (legacy points)"}`).join(" · ")}. Settled competition XP is part of your total XP. Pending and legacy rewards are not spendable XP.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-5 text-[11.5px] leading-5 text-ink-muted">
        Signed in as {profile.display_name}. You only ever see your own results and rewards.
      </p>
    </section>
  );
}
