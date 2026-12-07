"use client";

import { useFormStatus } from "react-dom";

/** Submit button that shows it is working and cannot be pressed twice (a second press would find the link used). */
export function ContinueButton({ label, working }: { label: string; working: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      aria-busy={pending}
      className="press min-h-12 w-full rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 disabled:cursor-wait disabled:opacity-70"
      disabled={pending}
      type="submit"
    >
      {pending ? working : label}
    </button>
  );
}
