import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Icon } from "@/components/icons";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { SignUpForm } from "./sign-up-form";

export default function RegisterPage() {
  return (
    <main className="auth-theme grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>

        <div className="mt-6 text-center">
          <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full bg-white text-forest-800 ring-1 ring-lime-500/60"><Icon name="sparkles" size={26} /></span>
          <h1 className="mt-4 text-[2rem] font-semibold leading-tight tracking-tight">Start learning with NABTA.</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">Create a student account. A classroom join code is required to unlock lessons.</p>
        </div>

        <div className="nb-card mt-6 p-6">
          <OAuthButtons />
          <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            or use email
            <span className="h-px flex-1 bg-line" />
          </div>
          <SignUpForm configured={isSupabaseConfigured()} />
        </div>

        <div className="mt-4 rounded-xl border border-line bg-white p-4">
          <p className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
            <Icon className="mt-0.5 shrink-0" name="lock" size={14} />
            Teacher accounts are provisioned by a NABTA administrator. A teacher role cannot be self-selected during registration.
          </p>
        </div>

        <p className="mt-4 text-center text-sm text-ink-muted">
          Already have an account? <Link className="font-bold text-forest-800 underline underline-offset-2" href="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
