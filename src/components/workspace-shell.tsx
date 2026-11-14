"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { signOut } from "@/app/actions/auth";
import { Icon } from "@/components/ui/icon";
import type { AppRole } from "@/lib/auth/require-role";

type NavItem = {
  key: string;
  href: string;
  label: string;
  icon: "home" | "profile" | "book" | "progress";
  /** Section id on /teacher that this item jumps to, if any. */
  section?: string;
};

/**
 * Teacher destinations. There is exactly one teacher route (`/teacher`) plus the
 * per-classroom detail page, so Classes and Library are in-page sections rather
 * than invented routes — the same pattern the student shell uses.
 */
const TEACHER_NAV: NavItem[] = [
  { key: "studio", href: "/teacher", label: "Overview", icon: "home" },
  { key: "analytics", href: "/teacher/analytics", label: "Learning analytics", icon: "progress" },
  { key: "classes", href: "/teacher#classes", label: "My classrooms", icon: "profile", section: "classes" },
  { key: "library", href: "/teacher#library", label: "Lessons", icon: "book", section: "library" },
];

const SECTION_IDS = ["classes", "library"] as const;

export function WorkspaceShell({
  bleed = false,
  role,
  displayName,
  children,
}: {
  role: AppRole;
  bleed?: boolean;
  displayName: string;
  children: React.ReactNode;
}) {
  const isTeacher = role === "teacher";
  const title = isTeacher ? "Teacher workspace" : "My learning world";
  const items: NavItem[] = isTeacher
    ? TEACHER_NAV
    : [{ key: "world", href: "/student", label: "My world", icon: "home" }];

  // Same scroll-measure approach as the student shell: Home while at the top, then
  // whichever section has passed the 35% probe line.
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    const measure = () => {
      if (window.location.pathname.startsWith("/teacher/analytics")) {
        setSection(null);
        return;
      }
      if (window.scrollY < 120) {
        setSection(null);
        return;
      }
      const probe = window.innerHeight * 0.35;
      // Classes and Library are side-by-side columns, so both cross the probe line at
      // the same moment. Prefer the section named in the URL hash — that is the one the
      // teacher just navigated to — and fall back to document order when there is no hash.
      const inView = SECTION_IDS.filter((id) => {
        const el = document.getElementById(id);
        return el !== null && el.getBoundingClientRect().top <= probe;
      });
      if (inView.length === 0) {
        setSection(null);
        return;
      }
      const hash = window.location.hash.replace("#", "");
      setSection(inView.includes(hash as (typeof SECTION_IDS)[number]) ? hash : inView[0]);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("hashchange", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("hashchange", measure);
    };
  }, []);

  const pathname = usePathname();
  const onAnalytics = pathname.startsWith("/teacher/analytics");
  const activeKey = onAnalytics ? "analytics" : section ?? "studio";
  const isActive = (item: NavItem) => {
    if (item.key === "analytics") return onAnalytics;
    if (onAnalytics) return false; // a section anchor is not active while reading analytics
    return item.section ? section === item.section : activeKey === item.key;
  };

  return (
    <div className="surface-gradient min-h-screen text-ink" data-surface="teacher">
      {/* ---------- desktop rail ---------- */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-line bg-white lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Link aria-label="NABTA home" className="grid size-11 place-items-center rounded-lg" href="/">
            <span className="grid size-9 place-items-center rounded-lg bg-plant-600 text-white">
              <Icon name="leaf" size={20} />
            </span>
          </Link>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-extrabold tracking-[-0.02em] text-forest-800">NABTA</p>
            <p className="truncate text-[11px] text-ink-muted">{title}</p>
          </div>
        </div>

        <nav aria-label="Teacher" className="flex-1 space-y-1 px-3">
          {items.map((item) => {
            const active = isActive(item);
            return (
              <Link
                aria-current={active ? "location" : undefined}
                className={
                  active
                    ? "press flex min-h-11 items-center gap-3 rounded-xl bg-lime-50 px-3 py-2 text-sm font-bold text-forest-800 ring-1 ring-lime-500/40"
                    : "press flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-mint-50"
                }
                href={item.href}
                key={item.key}
              >
                <Icon className={active ? "text-forest-700" : "text-ink-muted"} name={item.icon} size={20} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line px-3 py-4">
          <p className="px-2 pb-2 text-[11px] font-semibold text-ink-muted">{displayName}</p>
          <form action={signOut}>
            <button
              className="press min-h-11 w-full rounded-xl border border-line-strong px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-mint-50"
              type="submit"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* ---------- mobile top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5">
          <Link aria-label="NABTA home" className="flex min-h-11 items-center gap-2" href="/">
            <span className="grid size-8 place-items-center rounded-lg bg-plant-600 text-white">
              <Icon name="leaf" size={16} />
            </span>
            <span className="text-[15px] font-extrabold tracking-[-0.02em] text-forest-800">NABTA</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="max-w-[8rem] truncate text-[11px] font-semibold text-ink-muted">{displayName}</span>
            <form action={signOut}>
              <button
                className="press grid size-11 place-items-center rounded-lg border border-line-strong text-ink-soft hover:bg-mint-50"
                type="submit"
              >
                <span className="sr-only">Sign out</span>
                <Icon name="arrow-right" size={20} />
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* ---------- content ---------- */}
      <main className={bleed ? "w-full" : "min-w-0 pb-28 lg:ms-64 lg:pb-0"}>
        {bleed ? (
          children
        ) : (
          <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:max-w-7xl lg:px-8 lg:py-9">{children}</div>
        )}
      </main>

      {/* ---------- mobile floating bar ---------- */}
      <nav
        aria-label="Teacher"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto mb-3 w-[min(22rem,calc(100%-1.5rem))] rounded-[26px] border border-line bg-surface p-2 shadow-[0_18px_40px_-18px_rgba(20,35,27,.35)] lg:hidden"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        <ul className="flex items-stretch gap-1">
          {items.map((item) => {
            const active = isActive(item);
            return (
              <li className="flex-1" key={item.key}>
                <Link
                  aria-current={active ? "location" : undefined}
                  className={
                    active
                      ? "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[18px] bg-forest-800 px-1 py-1.5 text-[10px] font-bold text-white"
                      : "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1.5 text-[10px] font-bold text-ink-muted"
                  }
                  href={item.href}
                >
                  <Icon name={item.icon} size={20} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
