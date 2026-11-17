"use client";

import { Icon } from "@/components/icons";

/**
 * Route-level error boundary for the student leaderboards page.
 *
 * `retry` is the documented recovery function: it re-fetches and re-renders the
 * segment. The thrown value is deliberately not rendered — server errors can carry
 * internals — and no error message or digest is exposed to the student.
 */
export default function LeaderboardsError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div
      className="mx-auto max-w-lg rounded-2xl border border-line bg-white p-7 text-center shadow-soft"
      role="alert"
    >
      <span
        aria-hidden="true"
        className="mx-auto grid size-12 place-items-center rounded-full bg-lime-soft text-forest-800"
      >
        <Icon name="award" />
      </span>
      <h1 className="mt-4 text-lg font-extrabold tracking-[-0.02em]">Leaderboards could not load</h1>
      <p className="mt-2 text-[13px] leading-6 text-ink-muted">
        Your XP is safe. Try again, and if it keeps happening let your teacher know.
      </p>
      <button className="nb-btn nb-btn-lime press mt-5 min-h-11" onClick={() => retry()} type="button">
        Try again
      </button>
    </div>
  );
}
