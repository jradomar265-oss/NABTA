import Image from "next/image";

export function TeachersSection() {
  return (
    <section
      aria-labelledby="teachers-title"
      className="scroll-mt-24 border-y border-line bg-mint-50 py-12 sm:py-16 lg:py-20"
      id="teachers"
    >
      <div className="mx-auto grid w-full max-w-[75rem] items-center gap-8 px-5 sm:px-10 lg:grid-cols-[1fr_1.08fr] lg:gap-14">
        <div className="lg:order-2">
          <p className="t-micro text-plant-600">For teachers</p>
          <h2 className="mt-3 text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[38px]" id="teachers-title">
            Evidence first — then the decision is yours.
          </h2>
          <p className="mt-4 max-w-[46ch] text-[15px] leading-7 text-ink-soft">
            Create a class, assign lessons, and draft objectives and challenges with AI assistance.
            Everything arrives as a draft for you to review and approve. Analytics shows accuracy and
            how much evidence exists — and says when there is not enough to judge.
          </p>
          <ul className="mt-6 space-y-3">
            <li className="flex items-start gap-2.5 text-[14px] leading-6 text-ink-soft">
              <span aria-hidden="true" className="mt-0.5 text-leaf-700">✓</span>
              <span><strong className="font-bold text-ink">Nothing is auto-published.</strong> Drafts become visible to students only after you approve and publish them.</span>
            </li>
            <li className="flex items-start gap-2.5 text-[14px] leading-6 text-ink-soft">
              <span aria-hidden="true" className="mt-0.5 text-leaf-700">✓</span>
              <span><strong className="font-bold text-ink">Sample sizes are always shown.</strong> Below three answers, accuracy is withheld rather than estimated.</span>
            </li>
            <li className="flex items-start gap-2.5 text-[14px] leading-6 text-ink-soft">
              <span aria-hidden="true" className="mt-0.5 text-leaf-700">✓</span>
              <span><strong className="font-bold text-ink">Interventions stay gated.</strong> Practice and follow-up checks exist only once you create, approve and assign them.</span>
            </li>
          </ul>
          <p className="mt-6 flex items-start gap-2.5 rounded-xl border border-line bg-surface-muted px-4 py-3 text-[13px] font-semibold leading-6 text-ink-soft">
            <span aria-hidden="true">◇</span>
            <span>NABTA explains what the evidence shows. It never makes academic decisions on its own.</span>
          </p>
        </div>

        <div className="lg:order-1">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]">
            <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-line bg-surface-muted px-3.5 py-2.5">
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
            </div>
            <Image
              alt="NABTA teacher analytics: challenge completion, students joined, objectives with usable evidence, and a learning-activity chart."
              className="h-auto w-full"
              height={1400}
              sizes="(max-width: 1024px) 100vw, 640px"
              src="/landing/teacher-analytics.png"
              width={1440}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
