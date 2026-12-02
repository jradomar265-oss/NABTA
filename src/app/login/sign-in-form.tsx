"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, type SignInState } from "@/app/actions/auth";

const initialState: SignInState = {};

export function SignInForm({ configured, teacherMode = false }: { configured: boolean; teacherMode?: boolean }) {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!state.next) return;
    router.replace(state.next);
    router.refresh();
  }, [router, state.next]);

  return (
    <form action={formAction} className="mt-7 space-y-5">
      <label className="block text-sm font-semibold text-[#29483c]">
        {teacherMode ? "School email address" : "Email address"}
        <input
          autoComplete="username"
          aria-invalid={Boolean(state.error)}
          className="nb-input mt-2 font-normal"
          name="email"
          required
          type="email"
        />
      </label>
      <div className="block text-sm font-semibold text-[#29483c]">
        <label htmlFor="sign-in-password">Password</label>
        <span className="relative mt-2 block">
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
            aria-label={passwordVisible ? "Hide password" : "Show password"}
            aria-pressed={passwordVisible}
            className="absolute inset-y-0 end-2 my-auto min-h-10 rounded-lg px-3 text-xs font-bold text-forest-700 hover:bg-mint-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-700"
            onClick={() => setPasswordVisible((visible) => !visible)}
            type="button"
          >
            {passwordVisible ? "Hide" : "Show"}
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
          Sign-in is not connected yet. Add the Supabase values from your project settings to the local environment file.
        </p>
      )}
      <button
        className="min-h-12 w-full rounded-full bg-lime-500 px-5 text-sm font-bold text-forest-900 shadow-lift transition-colors hover:bg-lime-600 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={!configured || pending || Boolean(state.next)}
        type="submit"
      >
        {pending || state.next ? "Opening your workspace..." : teacherMode ? "Sign in to NABTA" : "Sign in"}
      </button>
    </form>
  );
}
