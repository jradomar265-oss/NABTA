"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { useMessages } from "@/i18n/client";
import { common } from "@/i18n/messages/common";

/**
 * Submit button with a real pending state from the enclosing form's server action.
 * Disables itself while the action is in flight to prevent duplicate submissions.
 */
export function PendingSubmitButton({
  children,
  pendingLabel,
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
  const working = useMessages(common).states.working;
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
          <span aria-hidden="true" className="nabta-button-spinner" /> {pendingLabel ?? working}
        </>
      ) : (
        children
      )}
    </button>
  );
}
