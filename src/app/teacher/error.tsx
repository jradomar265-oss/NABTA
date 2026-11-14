"use client";

/** Route-level error boundary for the Teacher Studio. */
export default function TeacherError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-line bg-surface p-7 text-center">
      <h1 className="t-section">The studio could not load</h1>
      <p className="t-body mt-2">
        Your classes and lessons are safe. Try again, and if it keeps happening reload the page.
      </p>
      {error.digest ? <p className="mt-2 text-[11px] text-ink-muted">Reference: {error.digest}</p> : null}
      <button
        className="press mt-5 inline-flex min-h-11 items-center rounded-xl bg-lime-500 px-5 text-sm font-bold text-forest-900 hover:bg-lime-600"
        onClick={reset}
        type="button"
      >
        Try again
      </button>
    </div>
  );
}
