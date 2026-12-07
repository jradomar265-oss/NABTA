"use client";

import Link from "next/link";
import { useActionState } from "react";

import { requestPasswordReset, type ForgotState } from "@/app/actions/email-link";
import { useMessages } from "@/i18n/client";
import { authFlows } from "@/i18n/messages/auth-flows";

const initial: ForgotState = {};

export function ForgotForm({ configured }: { configured: boolean }) {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  const t = useMessages(authFlows).forgot;
  const message = state.status === "sent" ? t.sent : state.status === "invalid" ? t.invalid : state.status === "tooMany" ? t.tooMany : state.status === "unavailable" ? t.unavailable : null;
  const ok = state.status === "sent";

  return (
    <form action={action} className="mt-5 space-y-4">
      <label className="block text-sm font-semibold text-ink">
        {t.email}
        <input aria-invalid={state.status === "invalid"} autoComplete="email" className="nb-input mt-2 font-normal" dir="ltr" maxLength={254} name="email" required type="email" />
      </label>
      {message ? (
        <p aria-live="polite" className={`rounded-lg px-4 py-3 text-sm leading-6 ${ok ? "bg-leaf-50 text-leaf-700" : "bg-danger-50 text-danger-700"}`} role={ok ? "status" : "alert"}>
          {message}
        </p>
      ) : null}
      <button
        className="min-h-12 w-full rounded-full bg-plant-600 px-5 text-base font-semibold text-white transition-colors hover:bg-plant-700 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={!configured || pending}
        type="submit"
      >
        {pending ? t.sending : t.submit}
      </button>
      <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-forest-800 underline underline-offset-2" href="/login">{t.back}</Link>
    </form>
  );
}
