import Link from "next/link";

import { common } from "@/i18n/messages/common";
import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getMessages } from "@/i18n/server";

import { ProductShot } from "./product-shot";

export async function Hero() {
  const m = await getMessages(siteLandingSections);
  const c = await getMessages(common);
  return (
    <section className="pb-0 pt-10 text-center sm:pt-14 lg:pt-20">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <p className="t-micro text-plant-600">{c.brandTagline}</p>
        <h1 className="mx-auto mt-4 max-w-[18ch] text-4xl font-semibold leading-[1.02] text-ink sm:text-6xl lg:text-6xl">
          {m.hero.title}
        </h1>
        <p className="mx-auto mt-5 max-w-[54ch] text-base leading-7 text-ink-soft sm:text-lg">
          {m.hero.body}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link className="press inline-flex min-h-12 items-center justify-center rounded-full bg-lime-500 px-6 text-sm font-semibold text-forest-900 shadow-lift hover:bg-lime-600" href="/login">
            {m.enter}
          </Link>
          <a className="press inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface/70 px-6 text-sm font-semibold text-ink-soft hover:bg-mint-50 hover:text-ink" href="#how">
            {m.seeHow}
          </a>
        </div>
        <div aria-hidden="true" className="mt-9 flex flex-wrap items-center justify-center gap-2.5">
          <span className="t-micro text-ink-muted">{m.hero.learn}</span>
          <span className="h-px w-6 bg-line-strong" />
          <span className="t-micro text-plant-700">{m.hero.prove}</span>
          <span className="h-px w-6 bg-line-strong" />
          <span className="t-micro text-ink-muted">{m.hero.grow}</span>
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
