import Link from "next/link";
import { redirect } from "next/navigation";

import { signInWithOAuth } from "@/app/actions/auth";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";
import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function OAuthContinuePage({ searchParams }: { searchParams: Promise<{ provider?: string }> }) {
  const params = await searchParams;
  if (params.provider !== "google") redirect("/login?error=" + encodeURIComponent("Choose Google to continue."));

  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) redirect(await resolvePostAuthDestination());
  }

  return (
    <main className="auth-theme grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="nb-card mt-6 p-6">
          <span className="grid size-12 place-items-center rounded-full bg-lime-soft text-forest-800"><Icon name="lock" size={22} /></span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-[-0.03em]">Continue with Google</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            NABTA will use your Google account to sign you in. Google will show its own consent
            screen before sharing any account information.
          </p>
          <ul className="mt-4 space-y-2 text-xs leading-5 text-ink-soft">
            <li>• We receive your account identifier and the name/email Google shares.</li>
            <li>• We never receive your Google password.</li>
            <li>• A new account is a student account until an authorized classroom join is completed.</li>
            <li>• Selecting Google does not grant teacher access.</li>
          </ul>
          <form action={signInWithOAuth} className="mt-5">
            <input name="provider" type="hidden" value="google" />
            <button className="min-h-12 w-full rounded-full bg-forest-800 px-5 text-sm font-bold text-white" type="submit">
              Continue to Google
            </button>
          </form>
          <Link className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-ink-muted" href="/login">Cancel</Link>
        </div>
      </div>
    </main>
  );
}
