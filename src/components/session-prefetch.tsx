"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const PRIMARY_ROUTES: Record<"student" | "teacher", string[]> = {
  student: ["/student", "/student/buddy", "/student/profile", "/student/shop", "/student/competitions", "/student/leaderboards"],
  teacher: ["/teacher", "/teacher/analytics"],
};

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

/**
 * Warm Next's Router Cache once per signed-in user session.
 *
 * Priority order: the core role routes, then visible same-role links (covering
 * dynamic quest/classroom routes without guessing IDs). Prefetching happens after
 * idle, is capped at a small budget, and is skipped on data-saver/slow connections.
 * Next.js owns the cache entries and refreshes them when it detects stale data.
 */
export function SessionPrefetch({ role, scope }: { role: "student" | "teacher"; scope: string }) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const storageKey = `nabta:prefetch:v1:${scope}`;
    try {
      if (window.sessionStorage.getItem(storageKey)) return;
    } catch {
      return;
    }

    const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;

    let cancelled = false;
    const urls = new Set(PRIMARY_ROUTES[role]);
    const current = pathname?.split("?")[0] ?? "";

    for (const anchor of document.querySelectorAll<HTMLAnchorElement>(`a[href^="/${role}"]`)) {
      try {
        urls.add(new URL(anchor.href, window.location.origin).pathname);
      } catch {
        // Ignore malformed/external links.
      }
    }

    const queue = [...urls].filter((href) => href !== current).slice(0, 12);

    const run = () => {
      if (cancelled) return;
      // Commit the session marker only once prefetching actually starts, so an
      // effect cleanup (notably React StrictMode) cannot leave a marked-but-empty
      // session that never retries.
      try {
        window.sessionStorage.setItem(storageKey, "1");
      } catch {
        // Storage can be unavailable in hardened browsers; prefetch is optional.
      }
      queue.forEach((href, index) => {
        window.setTimeout(() => {
          if (cancelled) return;
          try {
            router.prefetch(href);
          } catch {
            // Prefetch failures must never affect the real navigation.
          }
        }, index * 280);
      });
    };

    type IdleWindow = Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    const idleWindow = window as IdleWindow;
    const handle = idleWindow.requestIdleCallback
      ? idleWindow.requestIdleCallback(run, { timeout: 2200 })
      : window.setTimeout(run, 1200);

    return () => {
      cancelled = true;
      if (idleWindow.cancelIdleCallback && typeof handle === "number") idleWindow.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [pathname, role, router, scope]);

  return null;
}
