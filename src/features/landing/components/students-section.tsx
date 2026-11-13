import { Icon } from "@/components/ui/icon";

const CARDS = [
  {
    icon: "path" as const,
    title: "Progress you can point at",
    body: "Completed lessons stay on the path, and the current step is always clear.",
  },
  {
    icon: "ask" as const,
    title: "A companion with limits",
    body: "It explains the lesson and gives hints. It states plainly that the teacher can see the questions a student asks.",
  },
  {
    icon: "bolt" as const,
    title: "XP for work completed",
    body: "Levels follow finished lessons and submitted challenges, not time spent on a page.",
  },
];

export function StudentsSection() {
  return (
    <section aria-labelledby="students-title" className="scroll-mt-24 py-12 sm:py-16 lg:py-20" id="students">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="max-w-[56ch]">
          <p className="t-micro text-plant-600">For students</p>
          <h2 className="mt-3 text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[38px]" id="students-title">
            A path you can see, and a companion you can ask.
          </h2>
          <p className="mt-4 text-[15px] leading-7 text-ink-soft">
            Students see where they have been and what comes next. Each lesson opens a quest with the
            lesson material, a short challenge, and a study companion that explains the material
            without giving away answers.
          </p>
        </div>

        <ul className="mt-8 grid gap-4 sm:grid-cols-3">
          {CARDS.map((card) => (
            <li className="rounded-2xl border border-line bg-surface p-5" key={card.title}>
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-plant-50 text-plant-700">
                <Icon name={card.icon} size={20} />
              </span>
              <h3 className="mt-4 text-[15px] font-bold tracking-[-0.01em]">{card.title}</h3>
              <p className="mt-1.5 text-[13px] leading-6 text-ink-muted">{card.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
