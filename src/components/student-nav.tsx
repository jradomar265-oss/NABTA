"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark } from "@/components/brand/nabta-logo";
import { Icon, type IconName } from "@/components/icons";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useI18n, useMessages } from "@/i18n/client";
import type { Messages } from "@/i18n/define";
import { common } from "@/i18n/messages/common";
import { shell } from "@/i18n/messages/shell";

type Item = { href: string; label: string; icon: IconName };
type StudentText = Messages<typeof shell.en>["student"];

const items = (t: StudentText): Item[] => [
  { href: "/student", label: t.home, icon: "home" },
  { href: "/student/plan", label: t.plan, icon: "map" },
  { href: "/student/chapters", label: t.chapters, icon: "book" },
  { href: "/student/buddy", label: t.buddy, icon: "bot" },
  { href: "/student/competitions", label: t.compete, icon: "target" },
  { href: "/student/leaderboards", label: t.ranks, icon: "award" },
  { href: "/student/shop", label: t.shop, icon: "layers" },
];
const profile = (t: StudentText): Item => ({ href: "/student/profile", label: t.profile, icon: "user" });

function isActive(pathname: string, href: string) {
  if (href === "/student") return pathname === "/student" || pathname.startsWith("/student/quest");
  return pathname === href || pathname.startsWith(href + "/");
}

/** Green bar at the top of every student page. */
export function StudentHeader({ displayName, xp, level }: { displayName: string; xp: number; level: number }) {
  const pathname = usePathname() ?? "/student";
  const { m, fmt } = useI18n(shell);
  const { brandName } = useMessages(common);
  const t = m.student;
  const all = items(t);
  const current = (href: string) => (isActive(pathname, href) ? "page" : undefined);
  const vars = { level: fmt.number(level), xp: fmt.number(xp) };
  return (
    <header className="mx-auto flex h-18 w-full max-w-[82rem] items-center justify-between gap-3 px-4 lg:px-6">
      <Link aria-label={t.homeLabel} className="flex min-h-11 items-center gap-3 text-base font-semibold text-white" href="/student">
        <BrandMark size={40} />
        {brandName}
      </Link>

      <nav aria-label={t.navLabel} className="hidden rounded-full bg-plant-700 p-1 lg:flex">
        {all.map((item) => (
          <Link
            aria-current={current(item.href)}
            className="press flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-white hover:bg-white/10 aria-[current=page]:bg-white aria-[current=page]:font-semibold aria-[current=page]:text-charcoal"
            href={item.href}
            key={item.href}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-1">
        {all.slice(4).map((item) => (
          <Link
            aria-current={current(item.href)}
            aria-label={item.label}
            className="press grid size-11 place-items-center rounded-full text-white aria-[current=page]:bg-white aria-[current=page]:text-charcoal lg:hidden"
            href={item.href}
            key={item.href}
          >
            <Icon name={item.icon} size={20} />
          </Link>
        ))}
        <LanguageSwitcher className="rounded-full text-white" compact tone="dark" />
        <Link aria-label={fmt.fill(t.profileLabel, vars)} className="flex min-h-11 items-center gap-3 text-end text-white" href="/student/profile">
          <span className="hidden sm:block">
            <span className="block max-w-40 truncate text-sm font-semibold leading-tight">{displayName}</span>
            <span className="block text-xs font-medium text-white">{fmt.fill(t.levelXp, vars)}</span>
          </span>
          <span className="grid size-11 place-items-center rounded-full bg-gold-300 text-base font-semibold text-charcoal">
            {displayName.trim().charAt(0).toUpperCase() || "N"}
          </span>
        </Link>
      </div>
    </header>
  );
}

/** Phone and tablet bar. Ranks and Shop sit in the header at these widths. */
export function StudentNav() {
  const pathname = usePathname() ?? "/student";
  const { m } = useI18n(shell);
  return (
    <nav aria-label={m.student.navLabel} className="s-nav">
      {[...items(m.student).slice(0, 4), profile(m.student)].map((item) => (
        <Link aria-current={isActive(pathname, item.href) ? "page" : undefined} href={item.href} key={item.href}>
          <Icon name={item.icon} size={20} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
