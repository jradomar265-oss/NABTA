"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { signOut } from "@/app/actions/auth";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Icon, type IconName } from "@/components/ui/icon";
import { useI18n, useMessages } from "@/i18n/client";
import type { Messages } from "@/i18n/define";
import { common } from "@/i18n/messages/common";
import { shell } from "@/i18n/messages/shell";
import type { SchoolContext } from "@/lib/schools/context";

type Membership = SchoolContext["memberships"][number];

type PageKey = keyof Messages<typeof shell.en>["school"]["pages"];
type Item = { path: string; key: PageKey; icon: IconName; manage?: boolean; also?: string };

/** Pages of the school portal. `manage` pages are for owners and admins only. Labels come from the shell catalogue. */
const SCHOOL_PAGES: Item[] = [
  { path: "/school", key: "overview", icon: "home" },
  { path: "/school/teachers", key: "teachers", icon: "profile" },
  { path: "/school/classes", key: "classes", icon: "school" },
  { path: "/school/students", key: "students", icon: "sprout", also: "/school/invitations" },
  { path: "/school/assignments", key: "assignments", icon: "book" },
  { path: "/school/analytics", key: "analytics", icon: "progress", manage: true },
  { path: "/school/axis", key: "axis", icon: "spark", manage: true },
  { path: "/school/reports", key: "reports", icon: "layers" },
  { path: "/school/subscription", key: "subscription", icon: "star", manage: true },
  { path: "/school/settings", key: "settings", icon: "lock", manage: true, also: "/school/audit" },
];

export function SchoolShell(props: { displayName: string; memberships: Membership[]; children: ReactNode }) {
  // useSearchParams needs a Suspense boundary; the fallback is the same shell with no school selected.
  return (
    <Suspense fallback={<Shell {...props} selectedId={null} />}>
      <ShellWithSchool {...props} />
    </Suspense>
  );
}

function ShellWithSchool(props: { displayName: string; memberships: Membership[]; children: ReactNode }) {
  const requested = useSearchParams().get("school");
  return <Shell {...props} selectedId={requested} />;
}

function Shell({
  displayName,
  memberships,
  selectedId,
  children,
}: {
  displayName: string;
  memberships: Membership[];
  selectedId: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { m } = useI18n(shell);
  const c = useMessages(common);
  const t = m.school;
  const roleLabel = (role: string) => (role === "owner" || role === "admin" || role === "teacher" ? c.roles[role] : role);
  // Same rule as resolveSchoolContext on the server: the requested school, else the first one.
  const selected = memberships.find((membership) => membership.school_id === selectedId) ?? memberships[0];
  const canManage = selected?.school_role === "owner" || selected?.school_role === "admin";
  const pages = selected ? SCHOOL_PAGES.filter((page) => canManage || !page.manage) : SCHOOL_PAGES.slice(0, 1);
  const href = (path: string) => (selected ? `${path}?school=${encodeURIComponent(selected.school_id)}` : path);
  const isActive = (page: Item) =>
    page.path === "/school"
      ? pathname === "/school"
      : pathname.startsWith(page.path) || Boolean(page.also && pathname.startsWith(page.also));

  return (
    <div className="surface-gradient min-h-screen text-ink" data-surface="teacher">
      {/* ---------- desktop rail ---------- */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-charcoal-line/40 bg-plant-800 text-white lg:flex">
        <div className="px-5 pt-5 [--text-color-ink-muted:var(--color-white)] [--text-color-ink:var(--color-white)]">
          <BrandLockup size={40} subtitle={t.title} />
        </div>

        <div className="mx-3 mt-5 rounded-lg border border-white/15 bg-white/6 px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-white/60">{t.school}</p>
          <p className="mt-1 truncate text-sm font-semibold text-white">{selected?.school_name ?? t.noSchool}</p>
          {selected ? <p className="text-xs text-gold-300">{roleLabel(selected.school_role)}</p> : null}
          {memberships.length > 1 ? (
            <details className="mt-2 text-sm">
              <summary className="min-h-11 cursor-pointer content-center text-white/80 hover:text-white">{t.switchSchool}</summary>
              <ul className="space-y-1 pb-1">
                {memberships
                  .filter((membership) => membership.school_id !== selected?.school_id)
                  .map((membership) => (
                    <li key={membership.id}>
                      <Link className="flex min-h-11 items-center rounded-md px-2 text-white/85 hover:bg-white/10" href={`/school?school=${membership.school_id}`}>
                        {membership.school_name}
                      </Link>
                    </li>
                  ))}
              </ul>
            </details>
          ) : null}
        </div>

        <nav aria-label={t.navLabel} className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
          {pages.map((page) => {
            const active = isActive(page);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "press flex min-h-11 items-center gap-3 rounded-lg bg-white/12 px-4 text-sm font-medium text-white"
                    : "press flex min-h-11 items-center gap-3 rounded-lg px-4 text-sm text-white/80 hover:bg-white/8 hover:text-white"
                }
                href={href(page.path)}
                key={page.path}
              >
                <Icon className={active ? "text-gold-300" : "text-white/70"} name={page.icon} size={20} />
                {t.pages[page.key]}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/15 px-3 py-4">
          <p className="truncate px-4 text-sm font-medium text-white">{displayName}</p>
          <p className="px-4 text-xs text-white/60">{t.account}</p>
          <LanguageSwitcher className="w-full px-4 font-normal" tone="dark" />
          <form action={signOut}>
            <button className="press min-h-11 w-full rounded-lg px-4 text-start text-sm text-white/75 hover:bg-white/8 hover:text-white" type="submit">
              {c.actions.signOut}
            </button>
          </form>
        </div>
      </aside>

      {/* ---------- phone and tablet ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0">
            <BrandLockup size={30} wordmarkClassName="text-base" />
            <p className="truncate text-xs font-semibold text-ink-muted">{selected?.school_name ?? t.title}</p>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <form action={signOut}>
              <button className="press grid size-11 place-items-center rounded-lg border border-line-strong text-ink-soft hover:bg-mint-50" type="submit">
                <span className="sr-only">{c.actions.signOut}</span>
                <Icon name="arrow-right" size={20} />
              </button>
            </form>
          </div>
        </div>
        <nav aria-label={t.navLabel} className="flex gap-1 overflow-x-auto px-2 pb-1">
          {pages.map((page) => {
            const active = isActive(page);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "inline-flex min-h-11 shrink-0 items-center border-b-3 border-plant-600 px-3 text-sm font-semibold text-ink"
                    : "inline-flex min-h-11 shrink-0 items-center border-b-3 border-transparent px-3 text-sm text-ink-muted hover:text-ink"
                }
                href={href(page.path)}
                key={page.path}
              >
                {t.pages[page.key]}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="min-w-0 pb-16 lg:ms-64 lg:pb-0">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:max-w-7xl lg:px-8 lg:py-9">{children}</div>
      </main>
    </div>
  );
}
