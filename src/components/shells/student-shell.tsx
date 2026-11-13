"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { signOut } from "@/app/actions/auth";
import { Icon, type IconName } from "@/components/ui/icon";
import { Avatar, XPMeter, cx } from "@/components/ui";

/**
 * Student shell.
 *
 * Desktop (lg+): persistent rail.
 * Below lg: top bar plus a floating four-item navigation bar. "Ask" points at the
 * companion inside the student's current lesson — the only real companion context
 * that exists — and renders disabled when the student has no assignment.
 *
 * The active item is derived from an IntersectionObserver over the page's own
 * section ids, so manual scrolling and link clicks agree.
 */

type NavItem = {
  key: string;
  href: string;
  label: string;
  icon: IconName;
  section?: string;
  available: boolean;
};

const UPCOMING = [
  { href: "/student/leaderboards", label: "Leaderboards" },
  { href: "/student/competitions", label: "Competitions" },
  { href: "/student/shop", label: "Shop" },
  { href: "/student/profile", label: "Profile" },
  { href: "/student/more", label: "More" },
];

/** Section id → nav key. Ids live on the page, not here. */
const SECTION_TO_KEY: Record<string, string> = { stem: "learn", profile: "profile" };

export function StudentShell({
  displayName,
  xp,
  level,
  askHref,
  children,
}: {
  displayName: string;
  xp: number;
  level: number;
  /** Deep link to the companion on the student's current lesson, when one exists. */
  askHref?: string;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/student";
  const [section, setSection] = useState<string | null>(null);

  const onQuest = pathname.startsWith("/student/quest");

  useEffect(() => {
    if (onQuest) return;

    const measure = () => {
      // "Home" is the honest state near the top of the page.
      if (window.scrollY < 120) {
        setSection(null);
        return;
      }
      const probe = window.innerHeight * 0.35;
      let current: string | null = null;
      for (const id of ["stem", "profile"]) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= probe) current = id;
      }
      setSection(current);
    };

    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [onQuest, pathname]);

  const activeKey = onQuest ? "ask" : section ? SECTION_TO_KEY[section] ?? "home" : "home";

  const items: NavItem[] = [
    { key: "home", href: "/student", label: "Home", icon: "home", available: true },
    { key: "learn", href: "/student#stem", label: "Learn", icon: "path", section: "stem", available: true },
    { key: "ask", href: askHref ?? "/student", label: "Ask", icon: "ask", available: Boolean(askHref) },
    { key: "profile", href: "/student#profile", label: "Profile", icon: "profile", section: "profile", available: true },
  ];

  return (
    <div className="surface-gradient min-h-screen overflow-x-clip text-ink" data-surface="student">
      {/* ---------- desktop rail ---------- */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-line bg-surface lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Link aria-label="NABTA home" className="grid size-11 place-items-center rounded-lg" href="/">
            <span className="grid size-9 place-items-center rounded-lg bg-plant-600 text-white">
              <Icon name="leaf" size={20} />
            </span>
          </Link>
          <p className="text-[17px] font-extrabold tracking-[-0.02em] text-forest-800">NABTA</p>
        </div>

        <nav aria-label="Student" className="flex-1 space-y-1 px-3">
          {items.map((item) => {
            const active = activeKey === item.key && item.available;
            return (
              <Link
                aria-current={active ? "location" : undefined}
                aria-disabled={item.available ? undefined : true}
                tabIndex={item.available ? undefined : -1}
                className={cx(
                  "press flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold",
                  active ? "bg-plant-50 text-plant-700" : "text-ink-soft hover:bg-mint-50",
                  item.available ? "" : "pointer-events-none opacity-45",
                )}
                href={item.href}
                key={item.key}
              >
                <Icon className={active ? "text-plant-600" : "text-ink-muted"} name={item.icon} size={20} />
                <span className="flex-1 truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="px-3 pb-3">
          <div className="rounded-lg bg-mint-50 px-3 py-2.5">
            <p className="t-micro">Not available yet</p>
            <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
              {UPCOMING.map((item) => (
                <li className="text-[11px] font-semibold text-ink-muted" key={item.href}>{item.label}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <Avatar className="shadow-[0_0_0_2px_var(--color-lime-600)]" name={displayName} size={34} tone="lime" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{displayName}</p>
              <p className="text-[11px] text-ink-muted">Level {level}</p>
            </div>
          </div>
          <div className="mt-2"><XPMeter level={level} tone="lime" xp={xp} /></div>
          <form action={signOut} className="mt-2">
            <button className="press min-h-11 w-full rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-mint-50" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* ---------- mobile / tablet top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5">
          <Link aria-label="NABTA home" className="flex min-h-11 items-center gap-2" href="/">
            <span className="grid size-8 place-items-center rounded-lg bg-plant-600 text-white"><Icon name="leaf" size={16} /></span>
            <span className="text-[15px] font-extrabold tracking-[-0.02em] text-forest-800">NABTA</span>
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <XPMeter level={level} tone="lime" xp={xp} />
            <Avatar className="shadow-[0_0_0_2px_var(--color-lime-600)]" name={displayName} size={30} tone="lime" />
            <details className="group relative">
              <summary
                aria-label="More destinations"
                className="press grid size-11 cursor-pointer place-items-center rounded-lg border border-line-strong text-ink-soft marker:content-none hover:bg-mint-50 [&::-webkit-details-marker]:hidden"
              >
                <Icon name="more" size={20} />
              </summary>
              <div className="absolute end-0 z-40 mt-2 w-60 rounded-xl border border-line bg-surface p-2 shadow-[0_18px_40px_-20px_rgba(20,35,27,.45)]">
                <p className="t-micro px-2 pb-1.5 pt-1">Not available yet</p>
                <ul className="flex flex-wrap gap-x-3 gap-y-1 px-2 pb-2">
                  {UPCOMING.map((item) => (
                    <li className="text-[11px] font-semibold text-ink-muted" key={item.href}>{item.label}</li>
                  ))}
                </ul>
                <form action={signOut}>
                  <button className="press min-h-11 w-full rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold text-ink-soft" type="submit">
                    Sign out
                  </button>
                </form>
              </div>
            </details>
          </div>
        </div>
      </header>

      <main className="min-w-0 pb-28 lg:ms-64 lg:pb-0">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-9 xl:max-w-7xl 2xl:max-w-[84rem]">{children}</div>
      </main>

      {/* ---------- floating navigation (below lg) ---------- */}
      <nav
        aria-label="Student"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto mb-3 w-[min(26rem,calc(100%-1.5rem))] rounded-[26px] border border-line bg-surface p-2 shadow-[0_18px_40px_-18px_rgba(20,35,27,.35)] lg:hidden"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        <ul className="flex items-stretch gap-1">
          {items.map((item) => {
            const active = activeKey === item.key && item.available;
            return (
              <li className="min-w-0 flex-1" key={item.key}>
                <Link
                  aria-current={active ? "location" : undefined}
                  aria-disabled={item.available ? undefined : true}
                  tabIndex={item.available ? undefined : -1}
                  className={cx(
                    "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1.5 text-[10px] font-bold",
                    active ? "bg-forest-800 text-white" : "text-ink-muted",
                    item.available ? "" : "pointer-events-none opacity-45",
                  )}
                  href={item.href}
                >
                  <Icon name={item.icon} size={20} />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
