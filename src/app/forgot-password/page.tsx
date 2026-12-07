import type { Metadata } from "next";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { authFlows } from "@/i18n/messages/auth-flows";
import { getMessages } from "@/i18n/server";
import { isSupabaseConfigured } from "@/lib/supabase/server";

import { ForgotForm } from "./forgot-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages(authFlows)).forgot.metaTitle };
}

export default async function ForgotPasswordPage() {
  const t = (await getMessages(authFlows)).forgot;
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="nb-card mt-7 p-6">
          <h1 className="text-2xl font-semibold">{t.title}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{t.lead}</p>
          <ForgotForm configured={isSupabaseConfigured()} />
          <p className="mt-5 text-xs leading-5 text-ink-muted">{t.schoolNote}</p>
        </div>
      </div>
    </main>
  );
}
