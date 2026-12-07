import Link from "next/link";
import { redirect } from "next/navigation";

import { approveOAuthAuthorization, denyOAuthAuthorization } from "@/app/actions/oauth-server";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";
import { authFlows } from "@/i18n/messages/auth-flows";
import { getI18n } from "@/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function scopeLabel(scope: string, labels: Record<string, string>) {
  return Object.hasOwn(labels, scope) ? labels[scope] : scope;
}

export default async function OAuthConsentPage({ searchParams }: { searchParams: Promise<{ authorization_id?: string; error?: string }> }) {
  const params = await searchParams;
  const { m, fmt } = await getI18n(authFlows);
  const t = m.authorize;
  const authorizationId = params.authorization_id?.trim();
  if (!authorizationId) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
        <div className="nb-card w-full max-w-md p-6 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-lime-100 text-forest-800"><Icon name="lock" size={24} /></span>
          <h1 className="mt-4 text-2xl font-semibold">{t.requiredTitle}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{t.requiredBody}</p>
          <Link className="mt-5 flex min-h-11 items-center justify-center text-sm font-semibold text-forest-800" href="/login">{t.backToSignIn}</Link>
        </div>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?setup=required");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?error=" + encodeURIComponent(m.errors.signInFirst));

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
        <div className="nb-card w-full max-w-md p-6">
          <h1 className="text-2xl font-semibold">{t.unavailableTitle}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{t.unavailableBody}</p>
          <Link className="mt-5 flex min-h-11 items-center justify-center text-sm font-semibold text-forest-800" href="/student">{t.backToNabta}</Link>
        </div>
      </main>
    );
  }

  if (!("authorization_id" in data)) {
    redirect(data.redirect_url);
  }

  const scopes = data.scope.split(/\s+/).filter(Boolean);

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-lg">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="nb-card mt-6 p-6">
          <span className="grid size-12 place-items-center rounded-full bg-lime-100 text-forest-800"><Icon name="lock" size={24} /></span>
          <p className="mt-4 text-xs font-semibold text-forest-700">{t.eyebrow}</p>
          <h1 className="mt-1 text-2xl font-semibold">{fmt.fill(t.title, { client: data.client.name })}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{fmt.rich(t.signedInAs, { email: (chunk) => <span className="ltr-value">{chunk}</span> }, { email: data.user.email ?? "" })}</p>

          {params.error ? <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}

          <div className="mt-5 rounded-xl border border-line bg-surface-muted p-4">
            <p className="text-xs font-semibold text-ink-muted">{t.requested}</p>
            <ul className="mt-2 space-y-2 text-sm text-ink-soft">
              {scopes.length > 0 ? scopes.map((scope) => <li className="flex gap-2" key={scope}><span aria-hidden="true">•</span>{scopeLabel(scope, t.scopes)}</li>) : <li>{t.noScopes}</li>}
            </ul>
          </div>

          <p className="mt-4 break-all text-xs leading-5 text-ink-muted">{fmt.rich(t.redirect, { uri: (chunk) => <span className="ltr-value">{chunk}</span> }, { uri: data.redirect_uri })}</p>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <form action={denyOAuthAuthorization}>
              <input name="authorizationId" type="hidden" value={data.authorization_id} />
              <button className="min-h-12 w-full rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink-soft" type="submit">{t.deny}</button>
            </form>
            <form action={approveOAuthAuthorization}>
              <input name="authorizationId" type="hidden" value={data.authorization_id} />
              <button className="min-h-12 w-full rounded-full bg-forest-800 px-5 text-sm font-semibold text-white" type="submit">{t.allow}</button>
            </form>
          </div>
          <p className="mt-3 text-center text-xs leading-5 text-ink-muted">{t.footnote}</p>
        </div>
      </div>
    </main>
  );
}
