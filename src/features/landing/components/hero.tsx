import Link from "next/link";

import { ProductShot } from "./product-shot";

export function Hero() {
  return (
    <section className="pb-0 pt-10 text-center sm:pt-14 lg:pt-20">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <p className="t-micro text-plant-600">Learn. Play. Grow.</p>
        <h1 className="mx-auto mt-4 max-w-[18ch] text-[38px] font-extrabold leading-[1.02] tracking-[-0.04em] text-ink sm:text-[56px] lg:text-[68px]">
          One path. Every student. Visible progress.
        </h1>
        <p className="mx-auto mt-5 max-w-[54ch] text-[15px] leading-7 text-ink-soft sm:text-[17px]">
          NABTA turns each assigned lesson into the next step on a single learning path — with a
          companion beside the student and the evidence a teacher needs to help.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link className="press inline-flex min-h-12 items-center justify-center rounded-full bg-lime-500 px-6 text-[14px] font-extrabold text-forest-900 shadow-lift hover:bg-lime-600" href="/login">
            Enter NABTA
          </Link>
          <a className="press inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface/70 px-6 text-[14px] font-extrabold text-ink-soft hover:bg-mint-50 hover:text-ink" href="#how">
            See how it works
          </a>
        </div>
        <div aria-hidden="true" className="mt-9 flex flex-wrap items-center justify-center gap-2.5">
          <span className="t-micro text-ink-muted">Learn</span>
          <span className="h-px w-6 bg-line-strong" />
          <span className="t-micro text-plant-700">Prove</span>
          <span className="h-px w-6 bg-line-strong" />
          <span className="t-micro text-ink-muted">Grow</span>
        </div>
      </div>

      <div className="relative mt-10 sm:mt-12">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[-8%] mx-auto h-[70%] w-[70%] rounded-full bg-[radial-gradient(ellipse_at_50%_40%,var(--color-lime-400)_0%,rgba(212,245,107,0.28)_45%,transparent_70%)] blur-xl" />
        <div className="relative mx-auto w-full max-w-[68rem] px-5 sm:px-10">
          <div className="overflow-hidden rounded-t-2xl border border-b-0 border-line shadow-[var(--shadow-lift)]">
            <ProductShot priority />
          </div>
        </div>
      </div>
    </section>
  );
}
