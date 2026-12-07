import { Icon } from "@/components/ui/icon";
import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getMessages } from "@/i18n/server";

export async function StudentsSection() {
  const t = (await getMessages(siteLandingSections)).students;
  const CARDS = [
    { icon: "path" as const, ...t.progress },
    { icon: "ask" as const, ...t.companion },
    { icon: "bolt" as const, ...t.xp },
  ];
  return (
    <section aria-labelledby="students-title" className="scroll-mt-24 py-12 sm:py-16 lg:py-20" id="students">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="max-w-[56ch]">
          <p className="t-micro text-plant-600">{t.eyebrow}</p>
          <h2 className="mt-3 text-3xl font-semibold leading-[1.08] sm:text-4xl" id="students-title">
            {t.title}
          </h2>
          <p className="mt-4 text-base leading-7 text-ink-soft">
            {t.body}
          </p>
        </div>

        <ul className="mt-8 grid gap-4 sm:grid-cols-3">
          {CARDS.map((card) => (
            <li className="rounded-xl border border-line bg-surface p-5" key={card.icon}>
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-plant-50 text-plant-700">
                <Icon name={card.icon} size={20} />
              </span>
              <h3 className="mt-4 text-base font-semibold">{card.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-ink-muted">{card.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
