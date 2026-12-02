"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

type Item = { href: string; label: string; icon: IconName };

const ITEMS: Item[] = [
  { href: "/student", label: "Home", icon: "home" },
  { href: "/student/chapters", label: "Chapters", icon: "book" },
  { href: "/student/buddy", label: "Buddy", icon: "bot" },
  { href: "/student/competitions", label: "Compete", icon: "target" },
  { href: "/student/leaderboards", label: "Ranks", icon: "award" },
  { href: "/student/shop", label: "Shop", icon: "layers" },
  { href: "/student/profile", label: "Profile", icon: "user" },
];

function isActive(pathname: string, href: string) {
  if (href === "/student") return pathname === "/student" || pathname.startsWith("/student/quest");
  return pathname === href || pathname.startsWith(href + "/");
}

export function StudentNav() {
  const pathname = usePathname() ?? "/student";
  return (
    <div className="s-nav-shell">
      <nav aria-label="Student" className="s-nav">
        {ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link aria-current={active ? "page" : undefined} aria-label={item.label} href={item.href} key={item.href}>
              <Icon name={item.icon} size={19} />
              {active ? <span>{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
