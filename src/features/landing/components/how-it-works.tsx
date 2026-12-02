const STEPS = [
  { n: "1", title: "Assign", body: "A teacher assigns a lesson to a class. It becomes the next node on that class’s path." },
  { n: "2", title: "Learn", body: "The student studies the lesson in a quest, with the companion available for questions." },
  { n: "3", title: "Prove", body: "A short, published challenge checks understanding and is graded when the student submits it." },
  { n: "4", title: "Grow", body: "Progress and XP update, and the teacher sees the evidence behind them." },
];

export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="scroll-mt-24 py-12 sm:py-16 lg:py-20" id="how">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="max-w-[56ch]">
          <p className="t-micro text-plant-600">How it works</p>
          <h2 className="mt-3 text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[38px]" id="how-title">
            Assign, learn, prove, grow.
          </h2>
          <p className="mt-4 text-[15px] leading-7 text-ink-soft">Four steps, in the order they happen in NABTA.</p>
        </div>

        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <li className="rounded-2xl border border-line bg-surface p-5" key={step.n}>
              <span aria-hidden="true" className="inline-grid size-8 place-items-center rounded-full bg-white text-[12px] font-extrabold text-forest-800 ring-1 ring-lime-500/50">
                {step.n}
              </span>
              <h3 className="mt-4 text-[15px] font-bold tracking-[-0.01em]">{step.title}</h3>
              <p className="mt-1.5 text-[13px] leading-6 text-ink-muted">{step.body}</p>
            </li>
          ))}
        </ol>

        <p className="mt-5 text-[12px] leading-6 text-ink-muted">
          Only approved, published challenges are visible to students. Students cannot generate or
          publish assessments or interventions.
        </p>
      </div>
    </section>
  );
}
