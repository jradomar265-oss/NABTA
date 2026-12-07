import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadStudentCompetitionsView, type StudentCompetitionItem } from "@/lib/competitions/queries";
import type { CompetitionRow } from "@/lib/competitions/contract";
import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { studentCompetitions } from "@/i18n/messages/student-competitions";

export const dynamic = "force-dynamic";

type Phase = "upcoming" | "open" | "awaiting" | "completed";

type Text = Messages<typeof studentCompetitions.en>;

const PHASE_STYLE: Record<Phase, { chip: string }> = {
  upcoming: { chip: "bg-turquoise-50 text-forest-800" },
  open: { chip: "bg-lime-100 text-forest-800" },
  awaiting: { chip: "bg-gold-100 text-ink" },
  completed: { chip: "bg-mint-100 text-ink-soft" },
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

function formatWhen(fmt: Formatter, iso: string): string {
  return fmt.date(iso, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDeadline(t: Text, fmt: Formatter, iso: string, now: number): string {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60000);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);
  const span = minutes < 60
    ? fmt.plural(t.deadline.minutes, minutes)
    : hours < 36
      ? fmt.plural(t.deadline.hours, hours)
      : fmt.plural(t.deadline.days, days);
  return fmt.fill(diff >= 0 ? t.deadline.future : t.deadline.past, { span });
}

function awardLabel(t: Text, kind: string): string {
  if (kind === "xp_winner") return t.award.winner;
  if (kind === "xp_participation") return t.award.participation;
  return t.award.marks;
}

type OwnSubmission = { assessment_id: string; score: number; total: number; submitted_at: string };

function YourStatus({
  item,
  ownSubmission,
  t,
  fmt,
}: {
  item: StudentCompetitionItem;
  ownSubmission: OwnSubmission | undefined;
  t: Text;
  fmt: Formatter;
}) {
  const { competition, result, awards } = item;
  const s = t.status;

  const rows: Array<{ label: string; value: string; tone?: "good" | "muted" }> = [];

  if (ownSubmission) {
    rows.push({
      label: s.submission,
      value: fmt.fill(s.submissionValue, { score: fmt.number(ownSubmission.score), total: fmt.number(ownSubmission.total), when: formatWhen(fmt, ownSubmission.submitted_at) }),
    });
  } else if (competition.status === "published") {
    rows.push({ label: s.submission, value: s.notSubmitted, tone: "muted" });
  }

  if (result) {
    rows.push({
      label: s.result,
      value: fmt.fill(s.resultValue, {
        place: result.is_winner ? s.winner : fmt.fill(s.rank, { n: fmt.number(result.ord) }),
        score: fmt.number(result.best_score),
        total: fmt.number(result.best_total),
        percent: fmt.percent(result.best_pct),
      }),
      tone: result.is_winner ? "good" : undefined,
    });
  } else if (competition.status === "closed") {
    rows.push({ label: s.result, value: s.notInResults, tone: "muted" });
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
      label: s.rewards,
      value: [
        settledXp > 0 ? fmt.fill(s.settledXp, { xp: fmt.number(settledXp) }) : null,
        pendingXp > 0 ? fmt.fill(s.pendingXp, { xp: fmt.number(pendingXp) }) : null,
        legacyXp > 0 ? fmt.plural(s.legacyPoints, legacyXp) : null,
        marks > 0 ? fmt.plural(s.marks, marks) : null,
      ]
        .filter(Boolean)
        .join(" · "),
      tone: "good",
    });
  } else if (competition.status === "closed") {
    rows.push({ label: s.rewards, value: s.notAwarded, tone: "muted" });
  }

  if (rows.length === 0) return null;

  return (
    <dl className="mt-4 grid gap-1.5 rounded-xl bg-mint-50/70 p-3.5">
      {rows.map((row) => (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5" key={row.label}>
          <dt className="text-xs font-semibold text-ink-muted">{row.label}</dt>
          <dd
            className={
              row.tone === "good"
                ? "text-xs font-semibold text-forest-800"
                : row.tone === "muted"
                  ? "text-xs font-semibold text-ink-muted"
                  : "text-xs font-semibold text-ink-soft"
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
  const { m: t, fmt } = await getI18n(studentCompetitions);
  const view = await loadStudentCompetitionsView();

  if (view.status === "unconfigured") {
    return (
      <section>
        <h1 className="s-title">{t.title}</h1>
        <p className="mt-3 nb-card p-5 text-sm text-ink-muted">{t.unconfigured}</p>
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
      <h1 className="s-title">{t.title}</h1>
      <p className="mt-2 max-w-xl text-base text-ink-muted">
        {t.intro}
      </p>

      {ranked.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-lime-100 px-3 text-xs font-semibold text-forest-800">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-lime-500" />
            {fmt.fill(t.openCount, { n: fmt.number(openCount) })}
          </span>
          <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink-soft">
            {fmt.fill(t.totalCount, { n: fmt.number(ranked.length) })}
          </span>
        </div>
      )}

      {ranked.length === 0 ? (
        <div className="nb-card mt-5 p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800">
              <Icon name="award" size={20} />
            </span>
            <div>
              <p className="text-base font-semibold">{t.emptyTitle}</p>
              <p className="mt-1 text-xs leading-6 text-ink-muted">
                {t.emptyBody}
              </p>
              <p className="mt-3 text-xs font-semibold text-ink-soft">
                {fmt.fill(t.classes, { list: view.classrooms.length > 0 ? fmt.list(view.classrooms.map((room) => room.name)) : t.noClasses })}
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
              <li className="overflow-hidden rounded-xl border border-line bg-surface" key={competition.id}>
                <div className={`flex flex-wrap items-start justify-between gap-3 p-5 ${phase === "open" ? "bg-coral-500" : "bg-mint-100"}`}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold ${style.chip}`}>
                        {t.phase[phase]}
                      </span>
                      <span className="text-sm text-ink">{classroomName}</span>
                    </div>
                    <h2 className="mt-2 text-2xl font-semibold text-ink">{competition.title}</h2>
                  </div>
                  <div className="text-ink sm:text-end">
                    <p className="text-sm">
                      {phase === "upcoming" ? t.opens : phase === "completed" ? t.closed : t.closes}
                    </p>
                    <p className="text-base font-semibold">
                      {formatWhen(fmt, phase === "upcoming" ? competition.opens_at : competition.closes_at)}
                    </p>
                    <p className="text-sm">
                      {phase === "open"
                        ? formatDeadline(t, fmt, competition.closes_at, now)
                        : phase === "upcoming"
                          ? formatDeadline(t, fmt, competition.opens_at, now)
                          : phase === "completed"
                            ? fmt.fill(t.scored, { when: competition.closed_at ? formatDeadline(t, fmt, competition.closed_at, now) : "" }).trim()
                            : t.waitingClose}
                    </p>
                  </div>
                </div>

                <div className="p-5">
                <div className="flex flex-wrap gap-2">
                  {competition.xp_reward > 0 && (
                    <span className="inline-flex min-h-8 items-center rounded-full bg-lime-100 px-3 text-sm text-forest-700">
                      {fmt.fill(t.chips.winner, { xp: fmt.number(competition.xp_reward) })}
                    </span>
                  )}
                  {competition.participation_xp > 0 && (
                    <span className="inline-flex min-h-8 items-center rounded-full bg-lime-100 px-3 text-sm text-forest-700">
                      {fmt.fill(t.chips.participation, { xp: fmt.number(competition.participation_xp) })}
                    </span>
                  )}
                  {Number(competition.marks_reward) > 0 && (
                    <span className="inline-flex min-h-8 items-center rounded-full bg-lime-100 px-3 text-sm text-forest-700">
                      {fmt.plural(t.chips.marks, Number(competition.marks_reward))}
                    </span>
                  )}
                  <span className="inline-flex min-h-8 items-center rounded-full bg-lime-100 px-3 text-sm text-forest-700">
                    {fmt.fill(t.chips.top, { n: fmt.number(competition.winner_count) })}
                  </span>
                </div>

                <YourStatus fmt={fmt} item={item} ownSubmission={ownSubmission} t={t} />

                {phase === "open" && (
                  <p className="mt-3 text-xs leading-5 text-ink-muted">
                    {ownSubmission
                      ? t.openSubmitted
                      : t.openNotSubmitted}
                  </p>
                )}
                {phase === "awaiting" && (
                  <p className="mt-3 text-xs leading-5 text-ink-muted">
                    {t.awaitingNote}
                  </p>
                )}
                {phase === "completed" && awards.length > 0 && (
                  <p className="mt-3 text-xs leading-5 text-ink-muted">
                    {fmt.fill(t.rewardsNote, {
                      list: awards
                        .map((award) => fmt.fill(award.settlement_eligible ? (award.settled ? t.award.settled : t.award.pending) : t.award.legacy, {
                          label: awardLabel(t, award.kind),
                          amount: fmt.number(Number(award.amount)),
                        }))
                        .join(" · "),
                    })}
                  </p>
                )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-5 text-xs leading-5 text-ink-muted">
        {fmt.fill(t.signedInAs, { name: profile.display_name })}
      </p>
    </section>
  );
}
