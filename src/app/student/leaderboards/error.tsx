"use client";

import { Icon } from "@/components/icons";
import { useI18n } from "@/i18n/client";
import { studentLeaderboards } from "@/i18n/messages/student-leaderboards";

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
  const { m } = useI18n(studentLeaderboards);
  return (
    <div
      className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-7 text-center shadow-soft"
      role="alert"
    >
      <span
        aria-hidden="true"
        className="mx-auto grid size-12 place-items-center rounded-full bg-lime-100 text-forest-800"
      >
        <Icon name="award" />
      </span>
      <h1 className="mt-4 text-lg font-semibold">{m.errorTitle}</h1>
      <p className="mt-2 text-sm leading-6 text-ink-muted">
        {m.errorBody}
      </p>
      <button className="nb-btn nb-btn-lime press mt-5 min-h-11" onClick={() => retry()} type="button">
        {m.retry}
      </button>
    </div>
  );
}
