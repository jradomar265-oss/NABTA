import Image from "next/image";
import type { ReactNode } from "react";

import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getI18n } from "@/i18n/server";

export async function TeachersSection() {
  const { m, fmt } = await getI18n(siteLandingSections);
  const t = m.teachers;
  const bold = { b: (chunk: ReactNode) => <strong className="font-semibold text-ink">{chunk}</strong> };
  return (
    <section
      aria-labelledby="teachers-title"
      className="scroll-mt-24 border-y border-line bg-mint-50 py-12 sm:py-16 lg:py-20"
      id="teachers"
    >
      <div className="mx-auto grid w-full max-w-[75rem] items-center gap-8 px-5 sm:px-10 lg:grid-cols-[1fr_1.08fr] lg:gap-14">
        <div className="lg:order-2">
          <p className="t-micro text-plant-600">{t.eyebrow}</p>
          <h2 className="mt-3 text-3xl font-semibold leading-[1.08] sm:text-4xl" id="teachers-title">
            {t.title}
          </h2>
          <p className="mt-4 max-w-[46ch] text-base leading-7 text-ink-soft">
            {t.body}
          </p>
          <ul className="mt-6 space-y-3">
            {[t.autoPublish, t.sampleSizes, t.gated].map((point) => (
              <li className="flex items-start gap-2.5 text-sm leading-6 text-ink-soft" key={point}>
                <span aria-hidden="true" className="mt-0.5 text-leaf-700">✓</span>
                <span>{fmt.rich(point, bold)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 flex items-start gap-2.5 rounded-xl border border-line bg-surface-muted px-4 py-3 text-sm font-semibold leading-6 text-ink-soft">
            <span aria-hidden="true">◇</span>
            <span>{t.decisions}</span>
          </p>
        </div>

        <div className="lg:order-1">
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-lift)]">
            <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-line bg-surface-muted px-3.5 py-2.5">
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
            </div>
            <Image
              alt={t.imageAlt}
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
