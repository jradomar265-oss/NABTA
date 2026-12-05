import type { Metadata } from "next";
import Link from "next/link";

import { setPassword } from "@/app/actions/password";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Alert } from "@/components/ui";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { LinkSession } from "./link-session";

export const metadata: Metadata = { title: "Choose your password | NABTA" };
export const dynamic = "force-dynamic";

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink" data-surface="teacher">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="mt-6 rounded-xl border border-line bg-surface p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">Choose your password</h1>
          {user ? (
            <>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Your school created a NABTA teacher account for <span className="font-semibold text-ink">{user.email}</span>. Only you will know this password.
              </p>
              {params.error ? <div className="mt-4"><Alert tone="error">{params.error}</Alert></div> : null}
              <form action={setPassword} className="mt-5 space-y-4">
                <label className="block text-sm text-ink-soft">New password
                  <input autoComplete="new-password" className="nb-input mt-1" maxLength={72} minLength={8} name="password" required type="password" />
                </label>
                <label className="block text-sm text-ink-soft">Type it again
                  <input autoComplete="new-password" className="nb-input mt-1" maxLength={72} minLength={8} name="confirm" required type="password" />
                </label>
                <button className="press min-h-12 w-full rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">
                  Save and open my workspace
                </button>
              </form>
            </>
          ) : (
            <>
              <LinkSession />
              <Link className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-plant-600 hover:underline" href="/teacher-login">
                Teacher sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
