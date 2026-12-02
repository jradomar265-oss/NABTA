import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui";
import type { WorldQuest } from "@/features/student-world/types";
import { StemTrack } from "./stem-track";

/**
 * Knowledge Stem — NABTA's progression system.
 *
 * Server-rendered lesson list; the continuous rail is added by <StemTrack>.
 * Four states, each with a distinct shape and a non-colour cue:
 *   completed — compact 52 px leaf medallion + check
 *   active    — 88 px medallion + expanded inline lesson card
 *   available — 60 px ringed medallion + meta + start action
 *   locked    — 52 px muted medallion + prerequisite explanation
 */

type State = "completed" | "active" | "available" | "waiting" | "locked";

const STATE_OF: Record<WorldQuest["status"], State> = {
  completed: "completed",
  studied: "active",
  available: "available",
  waiting: "waiting",
  locked: "locked",
};

/** Wave pattern: centre, right, centre, left — repeats for any lesson count. */
const WAVE = [0, 1, 0, -1];

function offsetFor(index: number) {
  return WAVE[index % WAVE.length];
}

function Medallion({ state }: { state: State }) {
  const base = "grid place-items-center rounded-full";
  if (state === "completed")
    return <span className={cx(base, "size-13 bg-plant-600 text-white shadow-[0_0_0_4px_var(--color-plant-100)]")}><Icon name="check" size={24} /></span>;
  if (state === "active")
    return (
      <span className={cx(base, "size-22 bg-lime-500 text-forest-900 shadow-[0_0_0_5px_var(--color-lime-600),0_10px_24px_-8px_rgba(20,35,27,.45)]")}>
        <Icon name="play" size={28} />
      </span>
    );
  if (state === "waiting")
    return <span className={cx(base, "size-15 border-2 border-dashed border-plant-500 bg-lime-50 text-forest-800 shadow-[0_0_0_4px_var(--color-lime-50)]")}><Icon name="lock" size={20} /></span>;
  if (state === "available")
    return <span className={cx(base, "size-15 border-2 border-plant-500 bg-lime-50 text-forest-800 shadow-[0_0_0_4px_var(--color-lime-50)]")}><Icon name="arrow-right" size={20} /></span>;
  return <span className={cx(base, "size-13 border border-line bg-surface-muted text-ink-soft")}><Icon name="lock" size={20} /></span>;
}

function LessonFocus({ quest }: { quest: WorldQuest }) {
  const state = STATE_OF[quest.status];
  const started = quest.status === "studied";
  return (
    <section aria-labelledby="focus-title" className="overflow-hidden rounded-2xl border border-lime-400/60 bg-surface shadow-[0_1px_2px_rgba(20,35,27,.05),0_18px_40px_-28px_rgba(20,35,27,.45)]">
      <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:justify-between sm:p-7">
        <div className="min-w-0">
          <p className="t-micro text-plant-600">{quest.classroomName}</p>
          <h2 className="t-page mt-2 max-w-[24ch] text-balance" id="focus-title">{quest.title}</h2>
          {quest.objective ? <p className="t-body mt-2 max-w-[52ch]">{quest.objective}</p> : null}

          <dl className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            {quest.challengeQuestions > 0 ? (
              <div className="flex items-center gap-1.5">
                <Icon className="text-ink-muted" name="book" size={16} />
                <dt className="sr-only">Questions</dt>
                <dd className="t-meta">{quest.challengeQuestions} questions</dd>
              </div>
            ) : null}
            {quest.challengeMaxXp > 0 ? (
              <div className="flex items-center gap-1.5">
                <Icon className="text-forest-900/70" name="bolt" size={16} />
                <dt className="sr-only">Reward</dt>
                <dd className="t-meta text-forest-900/80">{quest.challengeMaxXp} XP</dd>
              </div>
            ) : null}
            <div className="flex items-center gap-1.5">
              <Icon className="text-ink-muted" name="layers" size={16} />
              <dt className="sr-only">Status</dt>
              <dd className="t-meta">{state === "active" ? "In progress" : "Ready to start"}</dd>
            </div>
          </dl>

          <Link
            className="press mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-lime-500 px-6 text-[15px] font-bold text-forest-900 shadow-[0_10px_24px_-14px_rgba(150,220,79,.9)] hover:bg-lime-600"
            href={`/student/quest/${quest.id}`}
          >
            {started ? "Continue lesson" : "Start lesson"}
            <Icon name="chevron" size={16} />
          </Link>
        </div>

        <div aria-hidden="true" className="hidden shrink-0 self-center sm:block">
          <svg fill="none" height="132" viewBox="0 0 96 96" width="132">
            <path d="M10 84c10-3.2 23-4.8 38-4.8s28 1.6 38 4.8" stroke="#C4DCCB" strokeLinecap="round" strokeWidth="2.8" />
            <path d="M48 82c-.6-11-.2-20 1.4-28.6" stroke="#2F7A3A" strokeLinecap="round" strokeWidth="3.2" />
            <path d="M50 60c-2.6-4.6-2.8-9-1-13.6" stroke="#2F7A3A" strokeLinecap="round" strokeWidth="2.6" />
            <path d="M51.6 51c2.4-5 5.8-8.2 10.6-10" stroke="#2F7A3A" strokeLinecap="round" strokeWidth="2.6" />
            <path d="M50.6 45c-11-1.6-18-6-18.6-16.6 11 .6 18 5.6 18.6 16.6Z" fill="#3F9A4E" />
            <path d="M52 34c9-3 14-9 13-18-9.4 2-14 8-13 18Z" fill="#57A845" />
            <path d="M50 55c-7.6 1.2-12.6-1.8-13.4-9 7.8-.2 12.8 2.8 13.4 9Z" fill="#86CB6B" />
            <path d="M54 22c3.6-3.4 5.8-6.6 6.4-9.6-4.2 1.4-6.6 4.2-6.4 9.6Z" fill="#A8DDB5" />
          </svg>
        </div>
      </div>
    </section>
  );
}

function Node({ quest, index, isLast }: { quest: WorldQuest; index: number; isLast: boolean }) {
  const state = STATE_OF[quest.status];
  const href = `/student/quest/${quest.id}`;
  const locked = state === "locked";

  return (
    <li
      className={cx(
        "relative flex flex-col items-center",
        // The waiting label sits between two bands, so it reserves its own space. It must
        // not carry last:pb-0 — that utility zeroes the padding when it is the final node
        // of a section, which is exactly the case that collided.
        state === "waiting" ? "pb-16" : "pb-6 last:pb-0",
      )}
      style={{ transform: `translateX(calc(var(--dir, 1) * ${offsetFor(index)} * var(--stem-offset)))` }}
    >
      <div data-stem-node="">
        <Medallion state={state} />
      </div>

      {state === "active" ? (
        <div className="mt-4 w-full max-w-[26rem] rounded-xl border border-mint-200 bg-surface p-4 text-start shadow-[0_8px_20px_-16px_rgba(20,35,27,.5)]">
          <div className="flex items-start justify-between gap-3">
            <h3 className="t-section leading-snug">{quest.title}</h3>
            <span className="shrink-0 rounded-full bg-lime-50 px-2.5 py-0.5 text-[11px] font-bold text-forest-800">Current</span>
          </div>
          {quest.objective ? <p className="t-body mt-1 line-clamp-2">{quest.objective}</p> : null}
          <div className="mt-3 flex items-center gap-4">
            {quest.challengeQuestions > 0 ? <span className="t-meta">{quest.challengeQuestions} questions</span> : null}
            {quest.challengeMaxXp > 0 ? <span className="t-meta text-forest-900/80">{quest.challengeMaxXp} XP</span> : null}
          </div>
          <Link className="press mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-plant-700 hover:text-plant-800" href={href}>
            Continue <Icon name="chevron" size={16} />
          </Link>
        </div>
      ) : (
        <div className="mt-2 max-w-[18rem] text-center">
          {state === "completed" ? (
            <Link className="press inline-flex min-h-11 items-center gap-1.5 py-2 text-[13px] font-semibold text-ink-soft hover:text-plant-700" href={href}>
              {quest.title}
            </Link>
          ) : state === "waiting" ? (
              <>
                <p className="text-[13px] font-semibold text-ink-soft">{quest.title}</p>
                <p className="mt-0.5 text-[11px] font-semibold text-plant-600">Waiting for your teacher</p>
              </>
            ) : locked ? (
            <>
              <p className="text-[13px] font-semibold text-ink-muted">{quest.title}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-ink-muted">Finish the earlier lesson in this class to unlock</p>
            </>
          ) : (
            <>
              <Link className="press text-[13px] font-semibold text-ink-soft hover:text-plant-700" href={href}>{quest.title}</Link>
              <p className="mt-0.5 text-[11px] font-semibold text-plant-600">
                {quest.challengeQuestions > 0 ? `${quest.challengeQuestions} questions` : "Start lesson"}
                {quest.challengeMaxXp > 0 ? ` · ${quest.challengeMaxXp} XP` : ""}
              </p>
            </>
          )}
        </div>
      )}
      {isLast ? null : <span className="sr-only">then</span>}
    </li>
  );
}

export function KnowledgeStem({ quests, activeId }: { quests: WorldQuest[]; activeId?: string }) {
  // Bottom-to-top: the first lesson sits at the bottom and later lessons rise
  // above it. Reversing keeps DOM order and visual order identical, so keyboard
  // navigation follows the same order the eye reads.
  const ordered = [...quests].reverse();

  const activeIndex = ordered.findIndex((q) => q.id === activeId);
  const currentIndex = ordered.findIndex(
    (q) => q.status === "studied" || q.status === "available" || q.status === "waiting",
  );
  // The stem is drawn from the current node downward through completed lessons.
  const grownFrom = activeIndex >= 0 ? activeIndex : currentIndex >= 0 ? currentIndex : 0;

  // Section bands follow the classroom a lesson belongs to, in visual order.
  const sections: Array<{ name: string; continued: boolean; items: Array<{ quest: WorldQuest; index: number }> }> = [];
  ordered.forEach((quest, index) => {
    const last = sections[sections.length - 1];
    if (last && last.name === quest.classroomName) last.items.push({ quest, index });
    else sections.push({ name: quest.classroomName, continued: false, items: [{ quest, index }] });
  });

  // A classroom can reappear when assignments interleave. "Continued" is decided by
  // LEARNING order (bottom-up), not by reading order: a band is a continuation when
  // the same classroom also appears BELOW it, i.e. earlier on the path.
  for (const section of sections) {
    const lastItem = section.items[section.items.length - 1];
    section.continued = ordered
      .slice(lastItem.index + 1)
      .some((quest) => quest.classroomName === section.name);
  }

  return (
    <StemTrack
      grownFrom={grownFrom}
      className="[--stem-offset:15px] sm:[--stem-offset:34px] lg:[--stem-offset:64px] relative mt-6"
    >
      <ol className="flex flex-col items-center">
        {sections.map((section, sectionIndex) => (
          <li className="w-full" key={`${section.name}-${sectionIndex}`}>
            <div className="mx-auto mb-5 flex w-full max-w-[30rem] items-center gap-3 rounded-xl border border-lime-400/50 bg-lime-50 px-4 py-2.5">
              <Icon className="shrink-0 text-forest-800" name="leaf" size={20} />
              <p className="flex-1 truncate text-[12px] font-bold uppercase tracking-[0.08em] text-forest-800">{section.name}</p>
              {section.continued ? (
                <span className="shrink-0 rounded-full bg-lime-400/50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-forest-900">
                  Continued
                </span>
              ) : null}
              <span className="shrink-0 text-[11px] text-ink-soft">
                {section.items.filter((item) => item.quest.status === "completed").length} of {section.items.length}
              </span>
            </div>
            <ul className="flex flex-col items-center">
              {section.items.map(({ quest, index }) => (
                <Node index={index} isLast={index === ordered.length - 1} key={quest.id} quest={quest} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </StemTrack>
  );
}

export { LessonFocus };
