import Link from "next/link";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { SignInForm } from "@/app/login/sign-in-form";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Icon } from "@/components/icons";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return (
    <main className="auth-theme grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>

        <div className="grid place-items-center pt-8">
          <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-white text-forest-800 ring-1 ring-lime-500/60 shadow-[0_14px_30px_-16px_rgba(150,220,79,0.9)]">
            <Icon name="bot" size={28} />
          </span>
        </div>
        <h1 className="mt-5 text-center text-[2rem] font-semibold leading-tight tracking-tight">Good to have you back.</h1>
        <p className="mt-2 text-center text-sm leading-6 text-muted">Use the account provided by your school or classroom.</p>
        {params.error ? <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}

        <div className="nb-card mt-7 p-6">
          <OAuthButtons />
          <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            or use email
            <span className="h-px flex-1 bg-line" />
          </div>
          <SignInForm configured={isSupabaseConfigured()} />
        </div>
        <p className="mt-5 text-center text-sm text-ink-muted">
          New to NABTA? <Link className="font-bold text-forest-800 underline underline-offset-2" href="/register">Create an account</Link>
        </p>
        <p className="mt-3 text-center text-xs leading-5 text-muted">Need access? Ask your teacher or school administrator.</p>
      </div>
    </main>
  );
}