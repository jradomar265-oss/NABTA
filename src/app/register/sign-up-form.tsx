"use client";

import { useActionState, useEffect } from "react";

import { signUp, type SignInState } from "@/app/actions/auth";
import { useI18n } from "@/i18n/client";
import { authLogin } from "@/i18n/messages/auth-login";

const initialState: SignInState = {};

export function SignUpForm({ configured }: { configured: boolean }) {
  const [state, formAction, pending] = useActionState(signUp, initialState);
  const { m } = useI18n(authLogin);

  useEffect(() => {
    if (state.next) window.location.assign(state.next);
  }, [state.next]);

  return (
    <form action={formAction} className="space-y-4">
      <label className="block text-sm font-semibold text-ink-soft">
        {m.register.name}
        <input autoComplete="name" className="nb-input mt-2 font-normal" maxLength={80} name="displayName" required />
      </label>
      <label className="block text-sm font-semibold text-ink-soft">
        {m.form.email}
        <input autoComplete="email" className="nb-input mt-2 font-normal" dir="ltr" name="email" required type="email" />
      </label>
      <label className="block text-sm font-semibold text-ink-soft">
        {m.form.password}
        <input autoComplete="new-password" className="nb-input mt-2 font-normal" minLength={8} name="password" required type="password" />
      </label>
      {state.error ? <p aria-live="polite" className="rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700">{state.error}</p> : null}
      {state.message ? <p aria-live="polite" className="rounded-lg bg-leaf-50 px-4 py-3 text-sm leading-6 text-leaf-700">{state.message}</p> : null}
      {!configured ? <p className="rounded-lg bg-leaf-50 px-4 py-3 text-sm leading-6 text-leaf-700">{m.register.notConfigured}</p> : null}
      <button className="min-h-12 w-full rounded-full bg-plant-600 px-5 text-base font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60" disabled={!configured || pending} type="submit">
        {pending ? m.register.creating : m.register.create}
      </button>
    </form>
  );
}
