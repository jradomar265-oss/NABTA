"use client";

import { useI18n } from "@/i18n/client";
import { studentHome } from "@/i18n/messages/student-home";

/** Route-level error boundary for the student workspace. */
export default function StudentError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const { m, fmt } = useI18n(studentHome);
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-7 text-center">
      <h1 className="t-section">{m.error.title}</h1>
      <p className="t-body mt-2">
        {m.error.body}
      </p>
      {error.digest ? <p className="mt-2 text-xs text-ink-muted">{fmt.rich(m.error.reference, { id: (c) => <span className="ltr-value">{c}</span> }, { digest: error.digest })}</p> : null}
      <button
        className="press mt-5 inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700"
        onClick={() => retry()}
        type="button"
      >
        {m.error.retry}
      </button>
    </div>
  );
}
