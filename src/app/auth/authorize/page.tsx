import Link from "next/link";
import { redirect } from "next/navigation";

import { approveOAuthAuthorization, denyOAuthAuthorization } from "@/app/actions/oauth-server";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function scopeLabel(scope: string) {
  const labels: Record<string, string> = {
    openid: "Confirm your identity",
    profile: "Basic profile information",
    email: "Email address",
  };
  return labels[scope] ?? scope;
}

export default async function OAuthConsentPage({ searchParams }: { searchParams: Promise<{ authorization_id?: string; error?: string }> }) {
  const params = await searchParams;
  const authorizationId = params.authorization_id?.trim();
  if (!authorizationId) {
    return (
      <main className="auth-theme grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
        <div className="nb-card w-full max-w-md p-6 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-lime-soft text-forest-800"><Icon name="lock" size={22} /></span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-[-0.03em]">Authorization request required</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">Open this page from the application that is requesting access to your NABTA account.</p>
          <Link className="mt-5 flex min-h-11 items-center justify-center text-sm font-bold text-forest-800" href="/login">Back to sign in</Link>
        </div>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?setup=required");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?error=" + encodeURIComponent("Sign in before authorizing an application."));

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) {
    return (
      <main className="auth-theme grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
        <div className="nb-card w-full max-w-md p-6">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em]">Authorization unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">That authorization request could not be loaded. It may have expired. Return to the application and try again.</p>
          <Link className="mt-5 flex min-h-11 items-center justify-center text-sm font-bold text-forest-800" href="/student">Back to NABTA</Link>
        </div>
      </main>
    );
  }

  if (!("authorization_id" in data)) {
    redirect(data.redirect_url);
  }

  const scopes = data.scope.split(/\s+/).filter(Boolean);

  return (
    <main className="auth-theme grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-lg">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="nb-card mt-6 p-6">
          <span className="grid size-12 place-items-center rounded-full bg-lime-soft text-forest-800"><Icon name="lock" size={22} /></span>
          <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-forest-700">Account authorization</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.03em]">{data.client.name} wants to access your NABTA account</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">You are signed in as {data.user.email}. Review what this application is requesting before continuing.</p>

          {params.error ? <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}

          <div className="mt-5 rounded-xl border border-line bg-surface-muted p-4">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">Requested access</p>
            <ul className="mt-2 space-y-2 text-sm text-ink-soft">
              {scopes.length > 0 ? scopes.map((scope) => <li className="flex gap-2" key={scope}><span aria-hidden="true">•</span>{scopeLabel(scope)}</li>) : <li>No scopes listed.</li>}
            </ul>
          </div>

          <p className="mt-4 break-all text-[11px] leading-5 text-ink-muted">Redirect destination: {data.redirect_uri}</p>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <form action={denyOAuthAuthorization}>
              <input name="authorizationId" type="hidden" value={data.authorization_id} />
              <button className="min-h-12 w-full rounded-full border border-line-strong bg-white px-5 text-sm font-bold text-ink-soft" type="submit">Deny</button>
            </form>
            <form action={approveOAuthAuthorization}>
              <input name="authorizationId" type="hidden" value={data.authorization_id} />
              <button className="min-h-12 w-full rounded-full bg-forest-800 px-5 text-sm font-bold text-white" type="submit">Allow access</button>
            </form>
          </div>
          <p className="mt-3 text-center text-[11px] leading-5 text-ink-muted">Only allow applications you recognize. You can revoke access later.</p>
        </div>
      </div>
    </main>
  );
}
