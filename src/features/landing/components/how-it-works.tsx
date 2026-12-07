import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getMessages } from "@/i18n/server";

export async function HowItWorks() {
  const t = (await getMessages(siteLandingSections)).how;
  const STEPS = [
    { n: "1", ...t.assign },
    { n: "2", ...t.learn },
    { n: "3", ...t.prove },
    { n: "4", ...t.grow },
  ];
  return (
    <section aria-labelledby="how-title" className="scroll-mt-24 py-12 sm:py-16 lg:py-20" id="how">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="max-w-[56ch]">
          <p className="t-micro text-plant-600">{t.eyebrow}</p>
          <h2 className="mt-3 text-3xl font-semibold leading-[1.08] sm:text-4xl" id="how-title">
            {t.title}
          </h2>
          <p className="mt-4 text-base leading-7 text-ink-soft">{t.intro}</p>
        </div>

        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <li className="rounded-xl border border-line bg-surface p-5" key={step.n}>
              <span aria-hidden="true" className="inline-grid size-8 place-items-center rounded-full bg-surface text-xs font-semibold text-forest-800 ring-1 ring-lime-500/50">
                {step.n}
              </span>
              <h3 className="mt-4 text-base font-semibold">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-ink-muted">{step.body}</p>
            </li>
          ))}
        </ol>

        <p className="mt-5 text-xs leading-6 text-ink-muted">
          {t.note}
        </p>
      </div>
    </section>
  );
}
