import type { Metadata } from "next";
import Link from "next/link";

import { confirmEmailLink } from "@/app/actions/email-link";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { authFlows } from "@/i18n/messages/auth-flows";
import { getI18n, getMessages } from "@/i18n/server";
import { isLinkType, isTokenHash, linkCopyKey } from "@/lib/auth/email-link";

import { ContinueButton } from "./continue-button";

export async function generateMetadata(): Promise<Metadata> {
  // no-referrer: the token in this page's address is never sent to another site.
  return { title: (await getMessages(authFlows)).link.metaTitle, referrer: "no-referrer", robots: { index: false, follow: false } };
}
export const dynamic = "force-dynamic";

type Params = Promise<{ token_hash?: string; type?: string; state?: string }>;

/** The landing page of every email link. Nothing is used until the person presses Continue. */
export default async function EmailLinkPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const { m } = await getI18n(authFlows);
  const t = m.link;
  const type = isLinkType(params.type) ? params.type : null;

  let body;
  if (params.state === "expired") {
    const text = type === "invite" ? t.expiredInvite : type === "recovery" ? t.expiredRecovery : t.expiredOther;
    body = (
      <>
        <h1 className="text-2xl font-semibold">{t.expiredTitle}</h1>
        <p className="mt-2 text-sm leading-6 text-ink-muted" role="alert">{text}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          {type !== "invite" ? (
            <Link className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" href="/forgot-password">{t.requestNew}</Link>
          ) : null}
          <Link className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" href={type === "invite" ? "/teacher-login" : "/login"}>{t.signIn}</Link>
        </div>
      </>
    );
  } else if (!type || !isTokenHash(params.token_hash)) {
    body = (
      <>
        <h1 className="text-2xl font-semibold">{t.incompleteTitle}</h1>
        <p className="mt-2 text-sm leading-6 text-ink-muted" role="alert">{t.incompleteBody}</p>
        <Link className="mt-5 inline-flex min-h-11 items-center text-sm font-semibold text-plant-600 hover:underline" href="/login">{t.signIn}</Link>
      </>
    );
  } else {
    const key = linkCopyKey(type);
    body = (
      <>
        <h1 className="text-2xl font-semibold">{t.titles[key]}</h1>
        <p className="mt-2 text-sm leading-6 text-ink-muted">{t.bodies[key]}</p>
        <form action={confirmEmailLink} className="mt-5">
          <input name="token_hash" type="hidden" value={params.token_hash} />
          <input name="type" type="hidden" value={type} />
          <ContinueButton label={t.submit} working={t.working} />
        </form>
        <p className="mt-4 text-xs leading-5 text-ink-muted">{t.why}</p>
      </>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5 py-10 text-ink" data-surface="teacher">
      <div className="w-full max-w-md">
        <div className="mx-auto w-fit"><BrandLockup size={40} /></div>
        <div className="mt-6 rounded-xl border border-line bg-surface p-6 sm:p-8">{body}</div>
      </div>
    </main>
  );
}
