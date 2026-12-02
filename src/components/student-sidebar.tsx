"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon, type IconName } from "@/components/icons";

type Item = { href: string; label: string; icon: IconName };

const ITEMS: Item[] = [
  { href: "/student", label: "Home", icon: "home" },
  { href: "/student/chapters", label: "Chapters", icon: "book" },
  { href: "/student/buddy", label: "Buddy", icon: "bot" },
  { href: "/student/competitions", label: "Competitions", icon: "target" },
  { href: "/student/leaderboards", label: "Leaderboards", icon: "award" },
  { href: "/student/shop", label: "Shop", icon: "layers" },
  { href: "/student/profile", label: "Profile", icon: "user" },
];

function isActive(pathname: string, href: string) {
  if (href === "/student") return pathname === "/student" || pathname.startsWith("/student/quest");
  return pathname === href || pathname.startsWith(href + "/");
}

/** Persistent white sidebar for the student app at desktop widths. */
export function StudentSidebar() {
  const pathname = usePathname() ?? "/student";
  return (
    <aside
      aria-label="Student"
      className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-e border-line bg-white px-3 py-5 lg:flex"
    >
      <BrandLockup className="px-2" size={36} />
      <nav className="mt-6 flex flex-col gap-1">
        {ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "press flex min-h-11 items-center gap-3 rounded-xl bg-lime-50 px-3 text-sm font-extrabold text-forest-800 ring-1 ring-lime-500/40"
                  : "press flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink-soft hover:bg-mint-50"
              }
              href={item.href}
              key={item.href}
            >
              <Icon className={active ? "text-forest-700" : "text-ink-muted"} name={item.icon} size={20} />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto rounded-xl border border-line bg-surface px-3 py-3">
        <p className="text-[11px] font-semibold leading-5 text-ink-muted">Learn. Play. Grow.</p>
      </div>
    </aside>
  );
}
