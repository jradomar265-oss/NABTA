"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { signOut } from "@/app/actions/auth";
import { Avatar, cx } from "@/components/ui";

/**
 * Teacher shell â€” Phase 1.
 *
 * Same design system as the student shell, different information architecture:
 * teacher destinations only, no XP, no gamification chrome. Teacher pages are
 * professional and desktop-first, but collapse cleanly on small screens.
 */

export const TEACHER_NAV = [
  { href: "/teacher", label: "Dashboard", glyph: "â–¦", available: true },
  { href: "/teacher", label: "Classrooms", glyph: "â–¤", available: true, match: "/teacher/classrooms" },
] as const;

function isActive(pathname: string, href: string, match?: string) {
  const target = match ?? href;
  if (target === "/teacher") return pathname === "/teacher";
  return pathname === target || pathname.startsWith(`${target}/`);
}

export function TeacherShell({ displayName, children }: { displayName: string; children: ReactNode }) {
  const pathname = usePathname() ?? "/teacher";

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-ink">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-line bg-surface lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <Link aria-label="NABTA home" className="grid size-10 place-items-center rounded-md bg-brand-800 text-lg font-bold text-white" href="/">
            N
          </Link>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">NABTA</p>
            <p className="truncate text-xs text-ink-muted">Teacher workspace</p>
          </div>
        </div>

        <nav aria-label="Teacher" className="flex-1 space-y-1 px-3">
          {TEACHER_NAV.map((item) => {
            const active = isActive(pathname, item.href, "match" in item ? item.match : undefined);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold transition-colors",
                  active ? "bg-brand-50 text-brand-800 ring-1 ring-brand-200" : "text-ink-soft hover:bg-surface-muted",
                )}
                href={item.href}
                key={item.label}
              >
                <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center text-base leading-none">
                  {item.glyph}
                </span>
                <span className="flex-1 truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-md px-2 py-2">
            <Avatar name={displayName} size={34} tone="brand" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{displayName}</p>
              <p className="text-xs text-ink-muted">Teacher</p>
            </div>
          </div>
          <form action={signOut} className="mt-2">
            <button
              className="w-full rounded-md border border-line-strong px-3 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-surface-muted"
              type="submit"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <Link aria-label="NABTA home" className="grid size-9 place-items-center rounded-md bg-brand-800 text-base font-bold text-white" href="/">
              N
            </Link>
            <span className="text-sm font-bold">Teacher</span>
          </div>
          <div className="flex items-center gap-2">
            {TEACHER_NAV.map((item) => (
              <Link
                className={cx(
                  "rounded-md px-2.5 py-1.5 text-xs font-bold",
                  isActive(pathname, item.href, "match" in item ? item.match : undefined)
                    ? "bg-brand-50 text-brand-800"
                    : "text-ink-soft",
                )}
                href={item.href}
                key={item.label}
              >
                {item.label}
              </Link>
            ))}
            <form action={signOut}>
              <button className="rounded-md border border-line-strong px-2.5 py-1.5 text-xs font-bold text-ink-soft" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="min-w-0 lg:ms-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
