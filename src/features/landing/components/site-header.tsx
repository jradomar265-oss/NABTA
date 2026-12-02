import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-canvas/88 backdrop-blur-md">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[75rem] items-center justify-between gap-6 px-5 sm:px-10">
        <BrandLockup />

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          <a className="inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-bold text-ink-soft hover:bg-mint-50 hover:text-ink" href="#students">
            For students
          </a>
          <a className="inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-bold text-ink-soft hover:bg-mint-50 hover:text-ink" href="#teachers">
            For teachers
          </a>
          <a className="inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-bold text-ink-soft hover:bg-mint-50 hover:text-ink" href="#how">
            How it works
          </a>
          <Link className="inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-bold text-ink-soft hover:bg-mint-50 hover:text-ink" href="/pricing">
            Pricing
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <Link className="inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-bold text-ink-soft" href="/login">
            Sign in
          </Link>
          <Link className="press inline-flex min-h-11 items-center justify-center rounded-full bg-lime-500 px-5 text-[13px] font-extrabold text-forest-900 shadow-[0_10px_24px_-14px_rgb(34_122_85/0.8)] hover:bg-lime-600" href="/login">
            Enter NABTA
          </Link>
        </div>
      </div>
    </header>
  );
}
