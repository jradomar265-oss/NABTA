import Link from "next/link";

import { LeafMark } from "./leaf-mark";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.8fr]">
          <div>
            <Link aria-label="NABTA home" className="inline-flex min-h-11 items-center gap-2.5" href="/">
              <LeafMark />
              <span className="text-[17px] font-extrabold tracking-[-0.02em]">NABTA</span>
            </Link>
            <p className="mt-3 max-w-[32ch] text-[13px] leading-6 text-ink-muted">
              A student-first learning platform. Learn. Play. Grow.
            </p>
          </div>

          <nav aria-labelledby="foot-explore">
            <h2 className="t-micro text-ink-muted" id="foot-explore">Explore</h2>
            <ul className="mt-3 space-y-1">
              <li><a className="inline-flex min-h-11 items-center text-[14px] font-semibold text-ink-soft hover:text-plant-700" href="#students">For students</a></li>
              <li><a className="inline-flex min-h-11 items-center text-[14px] font-semibold text-ink-soft hover:text-plant-700" href="#teachers">For teachers</a></li>
              <li><a className="inline-flex min-h-11 items-center text-[14px] font-semibold text-ink-soft hover:text-plant-700" href="#how">How it works</a></li>
            </ul>
          </nav>

          <nav aria-labelledby="foot-access">
            <h2 className="t-micro text-ink-muted" id="foot-access">Access</h2>
            <ul className="mt-3 space-y-1">
              <li><Link className="inline-flex min-h-11 items-center text-[14px] font-semibold text-ink-soft hover:text-plant-700" href="/login">Enter NABTA</Link></li>
              <li><Link className="inline-flex min-h-11 items-center text-[14px] font-semibold text-ink-soft hover:text-plant-700" href="/login">Sign in</Link></li>
            </ul>
          </nav>
        </div>

        <div className="flex flex-wrap justify-between gap-3 border-t border-line py-5 text-[12px] text-ink-muted">
          <span>© 2026 NABTA</span>
          <span>Learn. Play. Grow.</span>
        </div>
      </div>
    </footer>
  );
}
