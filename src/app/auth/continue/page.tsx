import Link from "next/link";
import { redirect } from "next/navigation";

import { signInWithOAuth } from "@/app/actions/auth";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";
import { authFlows } from "@/i18n/messages/auth-flows";
import { common } from "@/i18n/messages/common";
import { getMessages } from "@/i18n/server";
import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function OAuthContinuePage({ searchParams }: { searchParams: Promise<{ provider?: string }> }) {
  const params = await searchParams;
  const m = await getMessages(authFlows);
  if (params.provider !== "google") redirect("/login?error=" + encodeURIComponent(m.errors.chooseGoogle));

  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) redirect(await resolvePostAuthDestination());
  }

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="nb-card mt-6 p-6">
          <span className="grid size-12 place-items-center rounded-full bg-lime-100 text-forest-800"><Icon name="lock" size={24} /></span>
          <h1 className="mt-4 text-2xl font-semibold">{m.continue.title}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            {m.continue.body}
          </p>
          <ul className="mt-4 space-y-2 text-xs leading-5 text-ink-soft">
            <li>• {m.continue.receive}</li>
            <li>• {m.continue.noPassword}</li>
            <li>• {m.continue.student}</li>
            <li>• {m.continue.noTeacher}</li>
          </ul>
          <form action={signInWithOAuth} className="mt-5">
            <input name="provider" type="hidden" value="google" />
            <button className="min-h-12 w-full rounded-full bg-forest-800 px-5 text-sm font-semibold text-white" type="submit">
              {m.continue.submit}
            </button>
          </form>
          <Link className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-ink-muted" href="/login">{(await getMessages(common)).actions.cancel}</Link>
        </div>
      </div>
    </main>
  );
}
