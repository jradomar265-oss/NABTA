"use client";

import { useState } from "react";

/** Copies the join code and announces the result to assistive technology. */
export function CopyJoinCode({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be denied; the code stays selectable on screen.
    }
  }

  return (
    <span className="inline-flex items-center">
      <button
        className="press inline-flex min-h-11 items-center rounded-lg border border-line-strong px-2.5 text-[11px] font-bold text-ink-soft hover:bg-mint-50"
        onClick={copy}
        type="button"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Join code copied to clipboard" : ""}
      </span>
    </span>
  );
}
