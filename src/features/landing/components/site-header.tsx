"use client";

import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useMessages } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { shell } from "@/i18n/messages/shell";

const LINK = "flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-ink-soft hover:bg-mint-50 hover:text-ink";

export function SiteHeader() {
  const t = useMessages(shell).site;
  const c = useMessages(common);
  const links = [
    [t.features, "/#students"],
    [t.how, "/#how"],
    [t.schools, "/#schools"],
    [t.pricing, "/pricing"],
    [t.questions, "/#faq"],
  ];
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-canvas">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[75rem] items-center justify-between gap-3 px-5 sm:px-8">
        <BrandLockup />
        <nav aria-label={t.navLabel} className="hidden items-center lg:flex">
          {links.map(([label, href]) => <Link className={LINK} href={href} key={href}>{label}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher className="rounded-full" compact />
          <Link className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-medium text-white hover:bg-plant-700" href="/login">{c.actions.signIn}</Link>
          <details
            className="relative lg:hidden"
            onClick={(event) => { if ((event.target as HTMLElement).closest("a")) event.currentTarget.open = false; }}
            onKeyDown={(event) => { if (event.key === "Escape") event.currentTarget.open = false; }}
          >
            <summary aria-label={c.actions.menu} className="grid size-11 cursor-pointer list-none place-items-center rounded-full border border-line-strong text-ink [&::-webkit-details-marker]:hidden"><Icon name="menu" size={20} /></summary>
            <nav aria-label={t.navLabel} className="absolute end-0 top-13 w-56 rounded-lg border border-line bg-surface p-2 shadow-lift">
              {links.map(([label, href]) => <Link className={LINK} href={href} key={href}>{label}</Link>)}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
