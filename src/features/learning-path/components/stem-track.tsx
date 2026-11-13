"use client";

import { useEffect, useRef, useState } from "react";

import { catmullRomPath, grownTailPath, type Point } from "../lib/geometry";

/**
 * StemTrack — the only client component on the Student Home.
 *
 * It renders one continuous rail behind the server-rendered lesson list. The
 * geometry is measured from the real medallion centres, so it stays continuous
 * across resizes, breakpoints and direction changes. Without JavaScript the
 * lessons still render as a readable list — the rail is purely additive.
 */
export function StemTrack({
  children,
  grownFrom,
  className,
}: {
  children: React.ReactNode;
  /** Index of the current lesson; the rail is "grown" up to here. */
  grownFrom: number;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const casing = useRef<SVGPathElement>(null);
  const grown = useRef<SVGPathElement>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 1, h: 1 });

  useEffect(() => {
    const root = host.current;
    if (!root) return;

    const draw = () => {
      const rect = root.getBoundingClientRect();
      const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-stem-node]"));
      const points: Point[] = nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return { x: r.left - rect.left + r.width / 2, y: r.top - rect.top + r.height / 2 };
      });

      setBox({ w: Math.max(1, Math.round(rect.width)), h: Math.max(1, Math.round(rect.height)) });
      casing.current?.setAttribute("d", catmullRomPath(points));
      grown.current?.setAttribute("d", grownTailPath(points, grownFrom));
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(root);
    window.addEventListener("resize", draw);
    void document.fonts?.ready.then(draw);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", draw);
    };
  }, [grownFrom]);

  return (
    <div className={className} ref={host}>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${box.w} ${box.h}`}
      >
        <path ref={casing} fill="none" stroke="var(--color-lime-400)" strokeOpacity={0.45} strokeLinecap="round" strokeLinejoin="round" strokeWidth={14} />
        <path ref={grown} fill="none" stroke="var(--color-plant-600)" strokeLinecap="round" strokeLinejoin="round" strokeWidth={7} />
      </svg>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
