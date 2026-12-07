"use client";

import { useEffect, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { useI18n } from "@/i18n/client";
import { studentLesson } from "@/i18n/messages/student-lesson";

/**
 * CompanionJump - persistent access to the AI Study Buddy.
 *
 * The companion sits far below the lesson, so once it scrolls out of view this
 * renders a small pill that links to the EXISTING #ask section. It adds no
 * second companion, no conversation state and no route: the link is a plain
 * anchor, so navigation stays native and the deep link keeps working.
 */
export function CompanionJump({ targetId = "ask" }: { targetId?: string }) {
  const { m } = useI18n(studentLesson);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Entries can arrive batched and out of order after a large jump, so the
        // LAST record is the one that reflects the current geometry.
        const last = entries[entries.length - 1];
        if (last) setVisible(!last.isIntersecting);
      },
      { threshold: 0 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  if (!visible) return null;

  const jump = (event: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    event.preventDefault();
    // Hide immediately: after a multi-thousand-pixel jump the IntersectionObserver
    // callback can lag behind the scroll, which left the pill on screen briefly.
    setVisible(false);
    // Instant jump: the companion can be thousands of pixels away, and a long
    // smooth scroll both feels slow and is unreliable in some environments.
    // An instant move also satisfies prefers-reduced-motion by definition.
    target.scrollIntoView({ block: "start" });
    window.history.replaceState(null, "", `#${targetId}`);
  };

  return (
    <a
      className="press fixed z-20 hidden min-h-11 items-center gap-2 rounded-full border border-lime-400/60 bg-surface px-4 text-sm font-semibold text-forest-900 shadow-[0_10px_28px_-12px_rgba(20,35,27,.45)] hover:border-lime-500 lg:bottom-6 lg:end-6 lg:inline-flex"
      href={`#${targetId}`}
      onClick={jump}
    >
      <Icon name="ask" size={16} />
      {m.jump}
    </a>
  );
}
