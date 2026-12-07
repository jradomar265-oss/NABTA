"use client";

import { useState } from "react";

import { useI18n } from "@/i18n/client";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";

/** Copies the join code and announces the result to assistive technology. */
export function CopyJoinCode({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const { m } = useI18n(teacherClassroom);
  const t = m.snapshot;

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
        className="press inline-flex min-h-11 items-center rounded-full bg-charcoal px-5 text-sm font-semibold text-white hover:bg-charcoal-soft"
        onClick={copy}
        type="button"
      >
        {copied ? t.copied : t.copy}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? t.codeCopied : ""}
      </span>
    </span>
  );
}
