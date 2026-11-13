"use client";

import { useEffect } from "react";

/**
 * ScrollToHash - resolves a deep link once the target actually exists.
 *
 * Direct loads of /student/quest/{id}#ask stream a loading skeleton first, so the
 * browser's native anchor scroll runs before #ask is in the document and does
 * nothing. A frame loop can miss that window; a MutationObserver fires exactly
 * when the target appears.
 */
export function ScrollToHash({ id }: { id: string }) {
  useEffect(() => {
    const hash = "#" + id;
    if (window.location.hash !== hash) return;

    let done = false;
    let observer: MutationObserver | null = null;

    const stop = () => {
      observer?.disconnect();
      observer = null;
    };

    const scrollNow = () => {
      const el = document.getElementById(id);
      if (!el || el.getBoundingClientRect().height === 0) return false;
      done = true;
      stop();
      window.clearTimeout(timer);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      return true;
    };

    const timer = window.setTimeout(stop, 10_000);
    if (scrollNow()) return () => window.clearTimeout(timer);

    observer = new MutationObserver(() => {
      if (!done) scrollNow();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [id]);

  return null;
}
