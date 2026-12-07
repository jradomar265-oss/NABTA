"use client";

import { useState, useSyncExternalStore } from "react";

import { Icon } from "@/components/ui/icon";
import { useI18n } from "@/i18n/client";
import { studentHome } from "@/i18n/messages/student-home";

export type LearningEvent = { at: string; kind: "lesson" | "challenge"; title: string };

const BAR_AREA = 128;
const never = () => () => {};

/** The last seven days, in the student's own time zone. Tapping a day lists what was done. */
export function WeekProgress({ events }: { events: LearningEvent[] }) {
  const { m, fmt } = useI18n(studentHome);
  const t = m.week;
  // The server does not know the student's time zone, so days are placed after loading.
  const today = useSyncExternalStore(never, () => new Date().toDateString(), () => "");
  const [picked, setPicked] = useState(6);

  const days = Array.from({ length: 7 }, (_, index) => {
    if (!today) return { key: String(index), name: "", long: "", events: [] as LearningEvent[] };
    const date = new Date(today);
    date.setDate(date.getDate() - (6 - index));
    const key = date.toDateString();
    return {
      key,
      name: fmt.date(date, { weekday: "short" }),
      long: index === 6 ? t.today : fmt.date(date, { weekday: "long" }),
      events: events.filter((event) => new Date(event.at).toDateString() === key),
    };
  });
  const most = Math.max(1, ...days.map((day) => day.events.length));
  const week = days.flatMap((day) => day.events);
  const lessons = week.filter((event) => event.kind === "lesson").length;
  const challenges = week.length - lessons;
  const day = days[picked];

  return (
    <section aria-labelledby="week-title" className="rounded-2xl border border-line bg-surface p-5 text-ink">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-lg font-semibold" id="week-title">{t.title}</h2>
        <p className="text-sm">
          {fmt.fill(t.summary, { lessons: fmt.plural(t.lessons, lessons), challenges: fmt.plural(t.challenges, challenges) })}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-7">
        {days.map((item, index) => (
          <button
            aria-label={fmt.plural(t.dayDone, item.events.length, { day: item.long })}
            aria-pressed={picked === index}
            className="group flex flex-col items-center justify-end gap-2 rounded-md pb-1 text-xs aria-pressed:font-semibold"
            key={item.key}
            onClick={() => setPicked(index)}
            style={{ height: BAR_AREA + 44 }}
            type="button"
          >
            <span
              className={`day-bar grid w-8 max-w-[80%] place-items-center rounded-full text-sm font-semibold ${item.events.length === 0 ? "bg-mint-100 group-aria-pressed:bg-plant-500" : "bg-plant-600 text-white group-aria-pressed:bg-forest-700"}`}
              style={{ height: item.events.length === 0 ? 10 : Math.max(36, (item.events.length / most) * BAR_AREA) }}
            >
              {item.events.length || null}
            </span>
            <span className="h-4">{item.name}</span>
          </button>
        ))}
      </div>

      <div aria-live="polite" className="mt-3 min-h-20 rounded-xl bg-surface-muted px-4 py-3 text-sm">
        <p className="font-semibold">{day.long}</p>
        {day.events.length === 0 ? (
          <p className="mt-1">{day.long === t.today ? t.emptyToday : t.rest}</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {day.events.map((event) => (
              <li className="flex items-center gap-2" key={event.at + event.kind}>
                <Icon className="shrink-0" name={event.kind === "lesson" ? "book" : "star"} size={16} />
                <span className="min-w-0 truncate">{event.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
