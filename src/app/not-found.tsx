import Link from "next/link";

import { NotFoundEye } from "@/components/not-found-eye";
import { common } from "@/i18n/messages/common";
import { siteLanding } from "@/i18n/messages/site-landing";
import { getI18n, getMessages } from "@/i18n/server";

/**
 * Global 404 — "4 👁 4".
 *
 * The middle zero is a single curious eye that follows the pointer and drifts
 * back to centre when the cursor leaves. It is the only client-side part of the
 * page; everything else is static, so this route needs no session or data.
 */
export default async function NotFound() {
  const { m } = await getI18n(siteLanding);
  const c = await getMessages(common);
  const t = m.notFound;
  return (
    <main className="relative grid min-h-[100svh] place-items-center overflow-hidden bg-[radial-gradient(120%_90%_at_50%_-10%,var(--color-lime-50)_0%,var(--color-mint-50)_46%,#ffffff_78%)] px-5 py-16">
      <div aria-hidden="true" className="pointer-events-none absolute -end-28 -top-28 size-[26rem] rounded-full border border-lime-400/30" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -start-24 size-[22rem] rounded-full border border-lime-400/20" />

      <div className="relative w-full max-w-xl text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-semibold text-forest-700">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-lime-500" />
          {t.badge}
        </p>

        {/* The number reads 4-eye-4 in both directions, so it never mirrors. */}
        <div
          className="nf-word mt-7 flex select-none items-center justify-center gap-[0.06em] font-semibold leading-[0.82] text-forest-900"
          dir="ltr"
          style={{ fontSize: "clamp(4.6rem, 18vw, 9rem)" }}
        >
          <span aria-hidden="true">4</span>
          <NotFoundEye />
          <span aria-hidden="true">4</span>
        </div>
        <p className="sr-only">{t.srOnly}</p>

        <h1 className="mt-8 text-balance text-[clamp(1.5rem,4.4vw,2.15rem)] font-semibold leading-[1.12]">
          {t.title}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-ink-soft">
          {t.body}
        </p>

        <div className="mt-7 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
          <Link
            className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-lime-500 px-6 text-sm font-semibold text-forest-900 hover:bg-lime-600"
            href="/"
          >
            {t.home}
            <svg aria-hidden="true" data-dir="" fill="none" height="17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="17">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
          <Link
            className="press inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-forest-800 hover:bg-mint-50"
            href="/login"
          >
            {c.actions.signIn}
          </Link>
        </div>

        <p className="mt-6 text-xs font-semibold text-ink-muted">
          {t.stuck}
        </p>
      </div>
    </main>
  );
}
