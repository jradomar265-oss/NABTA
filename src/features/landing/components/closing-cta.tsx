import Link from "next/link";

import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getMessages } from "@/i18n/server";

export async function ClosingCta() {
  const m = await getMessages(siteLandingSections);
  return (
    <section aria-labelledby="closing-title" className="py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="relative overflow-hidden rounded-xl border border-line bg-[radial-gradient(120%_140%_at_88%_10%,var(--color-lime-50)_0%,transparent_55%),linear-gradient(120deg,var(--color-plant-50)_0%,var(--color-canvas)_60%)] px-6 py-10 sm:px-10 sm:py-14">
          <div className="relative">
            <p className="t-micro text-plant-600">{m.startHere}</p>
            <h2 className="mt-3 max-w-[20ch] text-3xl font-semibold leading-[1.08] sm:text-4xl" id="closing-title">
              {m.closing.title}
            </h2>
            <p className="mt-4 max-w-[46ch] text-base leading-7 text-ink-soft">
              {m.closing.body}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link className="press inline-flex min-h-12 items-center justify-center rounded-xl bg-plant-600 px-6 text-sm font-semibold text-white hover:bg-plant-700" href="/login">
                {m.enter}
              </Link>
              <Link className="press inline-flex min-h-12 items-center justify-center rounded-xl border border-line-strong px-6 text-sm font-semibold text-ink-soft hover:bg-mint-50 hover:text-ink" href="/login">
                {m.closing.existing}
              </Link>
            </div>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -end-14 size-[220px] rounded-full bg-[radial-gradient(circle_at_35%_30%,#f2ffd0_0%,var(--color-lime-400)_38%,var(--color-lime-500)_62%,rgba(199,240,74,0)_74%)] opacity-75 sm:size-[340px] sm:opacity-90" />
        </div>
      </div>
    </section>
  );
}
