"use client";

import { useFormStatus } from "react-dom";

export function MaterialSubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      className="inline-flex min-h-9 items-center justify-center rounded-lg bg-forest-800 px-3 text-[12px] font-bold text-white transition hover:bg-forest-900 disabled:cursor-not-allowed disabled:opacity-60"
      disabled={pending}
      type="submit"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}
