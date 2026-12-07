import Link from "next/link";

import { Badge, Card, EmptyState, ProgressBar, cx } from "@/components/ui";
import type { QuestStatus, WorldQuest } from "@/features/student-world/types";
import type { Messages } from "@/i18n/define";
import { getI18n } from "@/i18n/server";
import { studentPath } from "@/i18n/messages/student-path";

type PathText = Messages<typeof studentPath.en>;

/**
 * Assignment-driven learning path.
 *
 * Every node comes from `buildWorldQuests` (real teacher-assigned lessons). No
 * placeholder lessons, no invented curriculum. The four visual states map 1:1 onto
 * the existing QuestStatus values:
 *
 *   available → ready to start
 *   studied   → in progress (a lesson_study_progress row exists)
 *   completed → a graded submission exists
 *   locked    → an earlier lesson in the same classroom is not finished yet
 */

type State = "available" | "active" | "completed" | "locked";

const STATE_OF: Record<QuestStatus, State> = {
  available: "available",
  studied: "active",
  completed: "completed",
  waiting: "available",
  locked: "locked",
};

const STATE_META: Record<State, { tone: "brand" | "fresh" | "neutral" | "turquoise"; glyph: string }> = {
  completed: { tone: "fresh", glyph: "✓" },
  active: { tone: "brand", glyph: "▶" },
  available: { tone: "turquoise", glyph: "◆" },
  locked: { tone: "neutral", glyph: "·" },
};

/** Words for each state: badge label, call to action, and the hint shown under a locked lesson. */
function stateText(t: PathText, state: State) {
  if (state === "completed") return { label: t.states.completed, cta: t.cta.review, hint: "" };
  if (state === "active") return { label: t.states.active, cta: t.cta.continue, hint: "" };
  if (state === "available") return { label: t.states.available, cta: t.cta.start, hint: "" };
  return { label: t.states.locked, cta: "", hint: t.lockedHint };
}

function Medallion({ state }: { state: State }) {
  const base =
    "relative z-10 grid size-14 shrink-0 place-items-center rounded-full border-2 text-lg font-semibold";
  if (state === "completed") {
    return <span className={cx(base, "border-leaf-500 bg-leaf-500 text-white")}>{STATE_META.completed.glyph}</span>;
  }
  if (state === "active") {
    return (
      <span className={cx(base, "border-plant-600 bg-plant-600 text-white ring-4 ring-plant-100")}>
        {STATE_META.active.glyph}
      </span>
    );
  }
  if (state === "available") {
    return (
      <span className={cx(base, "border-turquoise-500 bg-surface text-turquoise-700")}>
        {STATE_META.available.glyph}
      </span>
    );
  }
  return <span className={cx(base, "border-line-strong bg-surface-muted text-ink-muted")}>{STATE_META.locked.glyph}</span>;
}

export async function LearningPath({ quests }: { quests: WorldQuest[] }) {
  const { m: t, fmt } = await getI18n(studentPath);
  if (quests.length === 0) {
    return (
      <EmptyState
        description={t.emptyBody}
        title={t.emptyTitle}
      />
    );
  }

  const completed = quests.filter((quest) => quest.status === "completed").length;
  const started = quests.filter((quest) => quest.status === "studied" || quest.status === "completed").length;
  const next = quests.find((quest) => quest.status === "studied") ?? quests.find((quest) => quest.status === "available");
  const allDone = completed === quests.length;

  return (
    <section aria-label={t.pathLabel}>
      <div className="mb-5 flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-surface px-5 py-4 shadow-soft">
        <div className="min-w-0">
          <p className="t-micro text-plant-500">{t.yourPath}</p>
          <h2 className="t-section mt-1">
            {next ? fmt.fill(t.next, { title: next.title }) : allDone ? t.allDone : t.yourPath}
          </h2>
          <p className="t-meta mt-1 text-ink-soft">
            {fmt.fill(t.summary, { started: fmt.plural(t.started, quests.length, { started: fmt.number(started) }), completed: fmt.number(completed) })}
          </p>
        </div>
        {next ? (
          <Link
            className="press inline-flex min-h-11 shrink-0 items-center rounded-md bg-plant-600 px-5 text-sm font-semibold text-white shadow-soft hover:bg-plant-700"
            href={`/student/quest/${next.id}`}
          >
            {stateText(t, STATE_OF[next.status]).cta}
          </Link>
        ) : null}
      </div>

      <ol className="min-w-0">
        {quests.map((quest, index) => {
          const state = STATE_OF[quest.status];
          const meta = { ...STATE_META[state], ...stateText(t, state) };
          const clickable = state !== "locked";
          const isLast = index === quests.length - 1;

          const body = (
            <Card
              className={cx(
                "min-w-0 flex-1 p-4",
                clickable ? "press hover:border-plant-200 hover:bg-plant-50/40" : "",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="t-micro">{quest.classroomName}</p>
                  <h3 className="t-section mt-1 leading-snug">{quest.title}</h3>
                </div>
                <Badge tone={meta.tone}>{meta.label}</Badge>
              </div>

              {quest.objective ? <p className="t-body mt-2 line-clamp-2">{quest.objective}</p> : null}

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="t-meta">{fmt.fill(t.step, { n: fmt.number(index + 1) })}</span>
                {quest.challengeQuestions > 0 ? <span className="t-meta">{fmt.plural(t.questions, quest.challengeQuestions)}</span> : null}
                {quest.challengeMaxXp > 0 ? <span className="t-meta text-gold-700">{fmt.fill(t.upToXp, { xp: fmt.number(quest.challengeMaxXp) })}</span> : null}
              </div>

              {meta.hint ? <p className="t-meta mt-2">{meta.hint}</p> : null}

              {clickable ? <p className="t-meta mt-3 font-semibold text-plant-700">{fmt.fill(t.ctaArrow, { cta: meta.cta })}</p> : null}
            </Card>
          );

          return (
            <li className="flex min-w-0 items-stretch gap-4 pb-3 last:pb-0" key={quest.id}>
              <div className="flex w-14 shrink-0 flex-col items-center self-stretch">
                <Medallion state={state} />
                {isLast ? null : <span aria-hidden="true" className="-mb-3 mt-1 w-0.5 grow rounded-full bg-line" />}
              </div>
              {clickable ? (
                <Link className="flex min-w-0 flex-1 rounded-lg" href={`/student/quest/${quest.id}`}>
                  {body}
                </Link>
              ) : (
                <div aria-disabled="true" className="flex min-w-0 flex-1 cursor-not-allowed">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {allDone ? (
        <p className="t-meta mt-4 rounded-md bg-leaf-50 px-3 py-2 text-plant-700">
          {t.allDoneNote}
        </p>
      ) : null}
    </section>
  );
}

export async function PathProgress({ quests }: { quests: WorldQuest[] }) {
  const { m: t, fmt } = await getI18n(studentPath);
  const completed = quests.filter((quest) => quest.status === "completed").length;
  const pct = quests.length ? (completed / quests.length) * 100 : 0;
  return (
    <ProgressBar
      label={t.progressLabel}
      tone="fresh"
      value={pct}
      valueLabel={fmt.plural(t.progressValue, quests.length, { done: fmt.number(completed) })}
    />
  );
}
