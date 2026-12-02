"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * Submit button with a real pending state from the enclosing form's server action.
 * Disables itself while the action is in flight to prevent duplicate submissions.
 */
export function PendingSubmitButton({
  children,
  pendingLabel = "Working…",
  className,
  disabled = false,
  title,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      aria-disabled={pending || disabled}
      className={className}
      disabled={pending || disabled}
      title={title}
      type="submit"
    >
      {pending ? (
        <>
          <span aria-hidden="true" className="nabta-button-spinner" /> {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
