"use client";

import Link from "next/link";
import { useState } from "react";

import { Icon, type IconName } from "@/components/ui/icon";
import type { WorldQuest } from "@/features/student-world/types";
import { useI18n } from "@/i18n/client";
import { studentHome } from "@/i18n/messages/student-home";

type Status = WorldQuest["status"];

const LEAVES_SHOWN = 5;

const LOOK: Record<Status, { leaf: string; icon: IconName; hasAction: boolean }> = {
  completed: { leaf: "fill-lime-500", icon: "check", hasAction: true },
  studied: { leaf: "fill-lime-300", icon: "star", hasAction: true },
  available: { leaf: "fill-gold-300", icon: "play", hasAction: true },
  waiting: { leaf: "fill-plant-400", icon: "book", hasAction: true },
  locked: { leaf: "fill-plant-700", icon: "lock", hasAction: false },
};

/** The student's lessons as one plant. Tapping a leaf shows that lesson. */
export function LessonPlant({ quests, nextId }: { quests: WorldQuest[]; nextId: string | null }) {
  const { m, fmt } = useI18n(studentHome);
  const t = m.plant;
  const nextIndex = quests.findIndex((quest) => quest.id === nextId);
  const focus = nextIndex < 0 ? quests.length - 1 : nextIndex;
  const start = Math.max(0, Math.min(focus - 2, quests.length - LEAVES_SHOWN));
  const leaves = quests.slice(start, start + LEAVES_SHOWN);

  const [selectedId, setSelectedId] = useState(quests[focus].id);
  const selected = quests.find((quest) => quest.id === selectedId) ?? quests[focus];
  const look = LOOK[selected.status];
  const action = selected.status === "locked" ? null : t.action[selected.status];
  const grown = quests.filter((quest) => quest.status === "completed").length;

  return (
    <section aria-label={t.label} className="grid items-center gap-x-6 gap-y-2 overflow-hidden rounded-xl bg-forest-700 p-5 text-white sm:grid-cols-[minmax(0,1fr)_20rem] sm:p-7">
      <div className="min-w-0 sm:self-stretch sm:flex sm:flex-col">
        <p className="text-sm text-white">{fmt.plural(t.grown, quests.length, { grown: fmt.number(grown) })}</p>
        <div aria-live="polite" className="mt-4 sm:mt-auto">
          <p className="text-sm text-white">{selected.classroomName}</p>
          <h2 className="mt-1 text-balance text-3xl font-semibold leading-tight">{selected.title}</h2>
          <p className="mt-2 text-sm text-white">
            {t.status[selected.status]}
            {selected.challengeQuestions > 0 && selected.status !== "completed" ? fmt.fill(t.upToXp, { xp: fmt.number(selected.challengeMaxXp) }) : ""}
          </p>
        </div>
        <div className="mt-5 min-h-13 sm:mb-auto">
          {look.hasAction && action ? (
            <Link className="pop pop-gold" href={`/student/quest/${selected.id}`}>{action}</Link>
          ) : null}
        </div>
      </div>

      <div className="plant" style={{ "--leaves": leaves.length } as React.CSSProperties}>
        <svg aria-hidden="true" className="plant-stem" fill="none" viewBox="0 0 320 328">
          <ellipse className="fill-forest-900" cx="160" cy="312" rx="120" ry="14" />
          <path className="stroke-lime-500" d={`M160 310V${258 - leaves.length * 49}`} pathLength={1} strokeLinecap="round" strokeWidth="7" />
        </svg>
        <span aria-hidden="true" className="plant-tip text-gold-300" style={{ "--i": leaves.length } as React.CSSProperties}>
          <Icon name={grown === quests.length ? "flower" : "sprout"} size={28} />
        </span>
        {leaves.map((quest, index) => (
          <button
            aria-label={fmt.fill(t.leafLabel, { title: quest.title, status: t.status[quest.status] })}
            aria-pressed={quest.id === selected.id}
            className="plant-leaf"
            data-side={index % 2 === 0 ? "right" : "left"}
            data-status={quest.status}
            key={quest.id}
            onClick={() => setSelectedId(quest.id)}
            style={{ "--i": index } as React.CSSProperties}
            type="button"
          >
            <svg aria-hidden="true" className="leaf" viewBox="0 0 112 68">
              <path className={LOOK[quest.status].leaf} d="M2 56C8 18 48 0 108 8C104 50 56 72 2 56Z" />
            </svg>
            <span className={quest.status === "locked" ? "text-white" : ""}><Icon name={LOOK[quest.status].icon} size={24} /></span>
          </button>
        ))}
      </div>
    </section>
  );
}
