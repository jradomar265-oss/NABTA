import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Icon } from "@/components/icons";
import { authLogin } from "@/i18n/messages/auth-login";
import { getI18n } from "@/i18n/server";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { SignUpForm } from "./sign-up-form";

export default async function RegisterPage() {
  const { m, fmt } = await getI18n(authLogin);
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>

        <div className="mt-6 text-center">
          <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full bg-surface text-forest-800 ring-1 ring-lime-500/60"><Icon name="sparkles" size={28} /></span>
          <h1 className="mt-4 text-4xl font-semibold leading-tight">{m.register.title}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{m.register.lead}</p>
        </div>

        <div className="nb-card mt-6 p-6">
          <OAuthButtons />
          <div className="my-5 flex items-center gap-3 text-xs font-semibold text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            {m.orEmail}
            <span className="h-px flex-1 bg-line" />
          </div>
          <SignUpForm configured={isSupabaseConfigured()} />
        </div>

        <div className="mt-4 rounded-xl border border-line bg-surface p-4">
          <p className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
            <Icon className="mt-0.5 shrink-0" name="lock" size={16} />
            {m.register.teacherNote}
          </p>
        </div>

        <p className="mt-4 text-center text-sm text-ink-muted">
          {fmt.rich(m.register.haveAccount, { link: (chunk) => <Link className="font-semibold text-forest-800 underline underline-offset-2" href="/login">{chunk}</Link> })}
        </p>
      </div>
    </main>
  );
}
