"use client";

import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";

const LINKS = [
  ["Features", "/#students"],
  ["How it works", "/#how"],
  ["For schools", "/#schools"],
  ["Pricing", "/pricing"],
  ["Questions", "/#faq"],
];
const LINK = "flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-ink-soft hover:bg-mint-50 hover:text-ink";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-canvas">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[75rem] items-center justify-between gap-3 px-5 sm:px-8">
        <BrandLockup />
        <nav aria-label="Primary" className="hidden items-center lg:flex">
          {LINKS.map(([label, href]) => <Link className={LINK} href={href} key={href}>{label}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          <Link className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-medium text-white hover:bg-plant-700" href="/login">Sign in</Link>
          <details
            className="relative lg:hidden"
            onClick={(event) => { if ((event.target as HTMLElement).closest("a")) event.currentTarget.open = false; }}
            onKeyDown={(event) => { if (event.key === "Escape") event.currentTarget.open = false; }}
          >
            <summary aria-label="Menu" className="grid size-11 cursor-pointer list-none place-items-center rounded-full border border-line-strong text-ink [&::-webkit-details-marker]:hidden"><Icon name="menu" size={20} /></summary>
            <nav aria-label="Primary" className="absolute end-0 top-13 w-56 rounded-lg border border-line bg-surface p-2 shadow-lift">
              {LINKS.map(([label, href]) => <Link className={LINK} href={href} key={href}>{label}</Link>)}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
