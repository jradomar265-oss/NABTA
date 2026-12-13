"use client";

import { useI18n } from "@/i18n/client";
import { teacherAnalytics } from "@/i18n/messages/teacher-analytics";

/** Route-level error boundary for Teacher Analytics. */
export default function AnalyticsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const { m, fmt } = useI18n(teacherAnalytics);
  const t = m.error;
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-7 text-center">
      <h1 className="t-section">{t.title}</h1>
      <p className="t-body mt-2">{t.body}</p>
      {error.digest ? <p className="mt-2 text-xs text-ink-muted">{fmt.fill(t.reference, { digest: error.digest })}</p> : null}
      <button
        className="press mt-5 inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700"
        onClick={() => retry()}
        type="button"
      >
        {t.retry}
      </button>
    </div>
  );
}
