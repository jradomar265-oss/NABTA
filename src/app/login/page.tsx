import Link from "next/link";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { SignInForm } from "@/app/login/sign-in-form";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Icon } from "@/components/icons";
import { authLogin } from "@/i18n/messages/auth-login";
import { getI18n } from "@/i18n/server";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const { m, fmt } = await getI18n(authLogin);
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>

        <div className="grid place-items-center pt-8">
          <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-surface text-forest-800 ring-1 ring-lime-500/60 shadow-[0_14px_30px_-16px_rgba(150,220,79,0.9)]">
            <Icon name="bot" size={28} />
          </span>
        </div>
        <h1 className="mt-5 text-center text-4xl font-semibold leading-tight">{m.login.title}</h1>
        <p className="mt-2 text-center text-sm leading-6 text-ink-muted">{m.login.lead}</p>
        {params.error ? <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}

        <div className="nb-card mt-7 p-6">
          <OAuthButtons />
          <div className="my-5 flex items-center gap-3 text-xs font-semibold text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            {m.orEmail}
            <span className="h-px flex-1 bg-line" />
          </div>
          <SignInForm configured={isSupabaseConfigured()} />
        </div>
        <p className="mt-5 text-center text-sm text-ink-muted">
          {fmt.rich(m.login.newTo, { link: (chunk) => <Link className="font-semibold text-forest-800 underline underline-offset-2" href="/register">{chunk}</Link> })}
        </p>
        <p className="mt-3 text-center text-xs leading-5 text-ink-muted">{m.login.needAccess}</p>
      </div>
    </main>
  );
}
