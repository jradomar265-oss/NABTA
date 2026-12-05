"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark } from "@/components/brand/nabta-logo";
import { Icon, type IconName } from "@/components/icons";

type Item = { href: string; label: string; icon: IconName };

const ITEMS: Item[] = [
  { href: "/student", label: "Home", icon: "home" },
  { href: "/student/plan", label: "My plan", icon: "map" },
  { href: "/student/chapters", label: "Chapters", icon: "book" },
  { href: "/student/buddy", label: "Buddy", icon: "bot" },
  { href: "/student/competitions", label: "Compete", icon: "target" },
  { href: "/student/leaderboards", label: "Ranks", icon: "award" },
  { href: "/student/shop", label: "Shop", icon: "layers" },
];
const PROFILE: Item = { href: "/student/profile", label: "Profile", icon: "user" };

function isActive(pathname: string, href: string) {
  if (href === "/student") return pathname === "/student" || pathname.startsWith("/student/quest");
  return pathname === href || pathname.startsWith(href + "/");
}

/** Green bar at the top of every student page. */
export function StudentHeader({ displayName, xp, level }: { displayName: string; xp: number; level: number }) {
  const pathname = usePathname() ?? "/student";
  const current = (href: string) => (isActive(pathname, href) ? "page" : undefined);
  return (
    <header className="mx-auto flex h-18 w-full max-w-[82rem] items-center justify-between gap-3 px-4 lg:px-6">
      <Link aria-label="NABTA home" className="flex min-h-11 items-center gap-3 text-base font-semibold text-white" href="/student">
        <BrandMark size={40} />
        NABTA
      </Link>

      <nav aria-label="Student" className="hidden rounded-full bg-plant-700 p-1 lg:flex">
        {ITEMS.map((item) => (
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
        {ITEMS.slice(4).map((item) => (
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
        <Link aria-label={`Your profile, level ${level}, ${xp} XP`} className="flex min-h-11 items-center gap-3 text-end text-white" href={PROFILE.href}>
          <span className="hidden sm:block">
            <span className="block max-w-40 truncate text-sm font-semibold leading-tight">{displayName}</span>
            <span className="block text-xs font-medium text-white">Level {level}, {xp} XP</span>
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
  return (
    <nav aria-label="Student" className="s-nav">
      {[...ITEMS.slice(0, 4), PROFILE].map((item) => (
        <Link aria-current={isActive(pathname, item.href) ? "page" : undefined} href={item.href} key={item.href}>
          <Icon name={item.icon} size={20} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
