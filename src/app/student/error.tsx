"use client";

/** Route-level error boundary for the student workspace. */
export default function StudentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-line bg-surface p-7 text-center">
      <h1 className="t-section">This page could not load</h1>
      <p className="t-body mt-2">
        Your progress is safe. Try again, and if it keeps happening let your teacher know.
      </p>
      {error.digest ? <p className="mt-2 text-[11px] text-ink-muted">Reference: {error.digest}</p> : null}
      <button
        className="press mt-5 inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-bold text-white hover:bg-plant-700"
        onClick={reset}
        type="button"
      >
        Try again
      </button>
    </div>
  );
}
