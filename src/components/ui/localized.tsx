"use client";

import type { ReactNode } from "react";

import { useI18n } from "@/i18n/client";
import { siteUi } from "@/i18n/messages/site-ui";

/**
 * The few words inside the shared primitives of ./index.tsx. Those primitives render on the
 * server and in Client Components alike, so the words come from these small Client Components,
 * which read the locale from the provider in the root layout. Props of the primitives are unchanged.
 */

/** The progress track of ProgressBar; `label` wins over the default "Progress". */
export function ProgressTrack({ label, pct, barClassName }: { label?: string; pct: number; barClassName: string }) {
  const { m } = useI18n(siteUi);
  return (
    <div
      aria-label={label ?? m.progress}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={pct}
      className="h-3 w-full overflow-hidden rounded-full bg-mint-100"
      role="progressbar"
    >
      <div className={barClassName} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** The two text lines of XPMeter. */
export function XPMeterText({ xp, level, toNext }: { xp: number; level: number; toNext: number }) {
  const { m, fmt } = useI18n(siteUi);
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold leading-tight text-ink">{fmt.fill(m.xp, { xp })}</p>
      <p className="text-xs leading-tight text-ink-muted">
        {fmt.fill(m.levelToNext, { level, toNext })}
      </p>
    </div>
  );
}

/** The <nav> of TabLinks, labelled "Sections". */
export function SectionsNav({ className, children }: { className: string; children: ReactNode }) {
  const { m } = useI18n(siteUi);
  return (
    <nav aria-label={m.sections} className={className}>
      {children}
    </nav>
  );
}
