"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn, type SignInState } from "@/app/actions/auth";
import { useI18n } from "@/i18n/client";
import { authLogin } from "@/i18n/messages/auth-login";
import { common } from "@/i18n/messages/common";

const initialState: SignInState = {};

export function SignInForm({ configured, teacherMode = false }: { configured: boolean; teacherMode?: boolean }) {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const router = useRouter();
  const t = useI18n(authLogin).m.form;
  const c = useI18n(common).m;

  useEffect(() => {
    if (!state.next) return;
    router.replace(state.next);
    router.refresh();
  }, [router, state.next]);

  return (
    <form action={formAction} className="mt-7 space-y-5">
      <label className="block text-sm font-semibold text-ink">
        {teacherMode ? t.schoolEmail : t.email}
        <input
          autoComplete="username"
          aria-invalid={Boolean(state.error)}
          className="nb-input mt-2 font-normal"
          dir="ltr"
          name="email"
          required
          type="email"
        />
      </label>
      <div className="block text-sm font-semibold text-ink">
        <span className="flex items-center justify-between gap-3">
          <label htmlFor="sign-in-password">{t.password}</label>
          <Link className="inline-flex min-h-11 items-center text-xs font-semibold text-forest-800 underline underline-offset-2" href="/forgot-password">{t.forgot}</Link>
        </span>
        <span className="relative mt-1 block">
          <input
            autoComplete="current-password"
            aria-invalid={Boolean(state.error)}
            className="nb-input pe-20 font-normal"
            id="sign-in-password"
            name="password"
            required
            type={passwordVisible ? "text" : "password"}
          />
          <button
            aria-label={passwordVisible ? t.hidePassword : t.showPassword}
            aria-pressed={passwordVisible}
            className="absolute inset-y-0 end-2 my-auto min-h-11 rounded-lg px-3 text-xs font-semibold text-forest-700 hover:bg-mint-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-700"
            onClick={() => setPasswordVisible((visible) => !visible)}
            type="button"
          >
            {passwordVisible ? t.hide : t.show}
          </button>
        </span>
      </div>
      {state.error && (
        <p aria-live="polite" className="rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700">
          {state.error}
        </p>
      )}
      {state.message && (
        <p aria-live="polite" className="rounded-lg bg-leaf-50 px-4 py-3 text-sm text-leaf-700" role="status">
          {state.message}
        </p>
      )}
      {!configured && (
        <p className="rounded-lg bg-leaf-50 px-4 py-3 text-sm leading-6 text-leaf-700">
          {t.notConfigured}
        </p>
      )}
      <button
        className="min-h-12 w-full rounded-full bg-plant-600 px-5 text-base font-semibold text-white transition-colors hover:bg-plant-700 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={!configured || pending || Boolean(state.next)}
        type="submit"
      >
        {pending || state.next ? t.opening : teacherMode ? t.teacherSubmit : c.actions.signIn}
      </button>
    </form>
  );
}
