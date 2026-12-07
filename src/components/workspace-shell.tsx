"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { signOut } from "@/app/actions/auth";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Icon } from "@/components/ui/icon";
import { useI18n, useMessages } from "@/i18n/client";
import type { Messages } from "@/i18n/define";
import { common } from "@/i18n/messages/common";
import { shell } from "@/i18n/messages/shell";
import type { AppRole } from "@/lib/auth/require-role";

type NavItem = {
  key: string;
  href: string;
  label: string;
  /** One word, for the phone bar. */
  short?: string;
  icon: "home" | "profile" | "book" | "progress" | "school" | "spark";
  /** Section id on /teacher that this item jumps to, if any. */
  section?: string;
};

/**
 * Teacher destinations. There is exactly one teacher route (`/teacher`) plus the
 * per-classroom detail page, so Classes and Library are in-page sections rather
 * than invented routes — the same pattern the student shell uses.
 */
const teacherNav = (t: Messages<typeof shell.en>["teacher"]): NavItem[] => [
  { key: "studio", href: "/teacher", label: t.overview, icon: "home" },
  { key: "agent", href: "/teacher/agent", label: t.axis, short: t.axisShort, icon: "spark" },
  { key: "analytics", href: "/teacher/analytics", label: t.analytics, short: t.analyticsShort, icon: "progress" },
  { key: "classes", href: "/teacher#classes", label: t.classes, short: t.classesShort, icon: "profile", section: "classes" },
  { key: "library", href: "/teacher#library", label: t.lessons, icon: "book", section: "library" },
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
  const { m } = useI18n(shell);
  const c = useMessages(common);
  const isTeacher = role === "teacher";
  const title = isTeacher ? m.teacher.title : m.student.home;
  const items: NavItem[] = isTeacher
    ? teacherNav(m.teacher)
    : [{ key: "world", href: "/student", label: m.student.home, icon: "home" }];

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
  const onClassroom = pathname.startsWith("/teacher/classrooms");
  const activeKey = onAnalytics ? "analytics" : pathname === "/teacher" ? section ?? "studio" : null;
  const isActive = (item: NavItem) => {
    if (item.key === "analytics") return onAnalytics;
    if (item.key === "agent") return pathname.startsWith("/teacher/agent");
    if (onAnalytics) return false; // a section anchor is not active while reading analytics
    if (onClassroom) return item.key === "classes";
    return item.section ? section === item.section : activeKey === item.key;
  };

  return (
    <div className="surface-gradient min-h-screen text-ink" data-surface="teacher">
      {/* ---------- desktop rail ---------- */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-charcoal-line/40 bg-plant-800 text-white lg:flex">
        <div className="px-5 py-5 [--text-color-ink-muted:var(--color-white)] [--text-color-ink:var(--color-white)]">
          <BrandLockup size={40} subtitle={title} />
        </div>

        <nav aria-label={m.teacher.navLabel} className="flex-1 space-y-1 px-3">
          {items.map((item) => {
            const active = isActive(item);
            return (
              <Link
                aria-current={active ? "location" : undefined}
                className={
                  active
                    ? "press flex min-h-12 items-center gap-3 rounded-lg bg-white/12 px-4 text-sm font-medium text-white"
                    : "press flex min-h-12 items-center gap-3 rounded-lg px-4 text-sm text-white/80 hover:bg-white/8 hover:text-white"
                }
                href={item.href}
                key={item.key}
              >
                <Icon className={active ? "text-gold-300" : "text-white/70"} name={item.icon} size={20} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/15 px-3 py-4">
          <p className="px-4 text-sm font-medium text-white">{displayName}</p>
          <LanguageSwitcher className="w-full px-4 font-normal" tone="dark" />
          <form action={signOut}>
            <button
              className="press min-h-11 w-full rounded-lg px-4 text-start text-sm text-white/75 hover:bg-white/8 hover:text-white"
              type="submit"
            >
              {c.actions.signOut}
            </button>
          </form>
        </div>
      </aside>

      {/* ---------- mobile top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5">
          <BrandLockup size={30} wordmarkClassName="text-base" />
          <div className="flex items-center gap-2">
            <span className="max-w-[8rem] truncate text-xs font-semibold text-ink-muted">{displayName}</span>
            <LanguageSwitcher compact />
            <form action={signOut}>
              <button
                className="press grid size-11 place-items-center rounded-lg border border-line-strong text-ink-soft hover:bg-mint-50"
                type="submit"
              >
                <span className="sr-only">{c.actions.signOut}</span>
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

      <nav aria-label={m.teacher.navLabel} className="s-nav">
        {items.map((item) => (
          <Link aria-current={isActive(item) ? "location" : undefined} href={item.href} key={item.key}>
            <Icon name={item.icon} size={20} />
            {item.short ?? item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
