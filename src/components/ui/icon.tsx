import type { SVGProps } from "react";

/**
 * NABTA icon set — one family, one grid.
 *
 * 24 px viewBox · 1.8 stroke · round caps and joins · `currentColor` only.
 * Direction-dependent icons (chevrons, arrows) carry `data-dir` and are mirrored
 * by the single RTL rule in globals.css — never by per-icon patches.
 */

/**
 * The only sizes the icon set allows. Four steps keep optical weight even
 * across the product and remove one-off overrides.
 */
export type IconSize = 16 | 20 | 24 | 28;

export type IconName =
  | "home"
  | "path"
  | "book"
  | "progress"
  | "profile"
  | "more"
  | "check"
  | "lock"
  | "play"
  | "star"
  | "trophy"
  | "chevron"
  | "arrow-left"
  | "leaf"
  | "layers"
  | "spark"
  | "ask"
  | "bolt"
  | "arrow-right";

const STROKE_WEIGHT = 1.8;

const strokeProps = () => ({
  fill: "none",
  stroke: "currentColor",
  strokeWidth: STROKE_WEIGHT,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

const FILLED = { fill: "currentColor" } as const;

type Spec = { d?: string; extra?: React.ReactNode; filled?: boolean; dir?: boolean };

const PATHS: Record<IconName, Spec> = {
  home: { d: "M4 11.2 12 4l8 7.2M6.6 10.4V20h10.8v-9.6" },
  path: { d: "M6 20c0-4 12-4 12-8S6 8 6 4" },
  book: { d: "M5 5.6A2.6 2.6 0 0 1 7.6 3H19v14.4H7.6A2.6 2.6 0 0 0 5 20V5.6ZM5 17.4h14" },
  progress: { d: "M4.5 19V10M9.5 19V5M14.5 19v-6M19.5 19V8" },
  profile: { d: "M12 12a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2ZM4.8 20.4a7.2 7.2 0 0 1 14.4 0" },
  more: { filled: true, extra: <><circle cx="5.4" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18.6" cy="12" r="1.6" /></> },
  check: { d: "M5 12.6 9.6 17 19 7.4" },
  lock: { d: "M6.2 10.8h11.6V20H6.2v-9.2ZM8.8 10.8V7.9a3.2 3.2 0 0 1 6.4 0v2.9" },
  play: { filled: true, extra: <path d="M8.4 5.6 19 12 8.4 18.4V5.6Z" /> },
  star: { filled: true, extra: <path d="M12 3.3l2.7 5.9 6.4.7-4.8 4.4 1.3 6.3L12 17.4l-5.6 3.2 1.3-6.3-4.8-4.4 6.4-.7L12 3.3Z" /> },
  trophy: { d: "M8 3.4h8v5.8a4 4 0 0 1-8 0V3.4ZM8 5.2H5.4v1.9a3 3 0 0 0 3 3M16 5.2h2.6v1.9a3 3 0 0 1-3 3M9.2 20.6h5.6M12 16.4v4.2" },
  chevron: { d: "M9.5 6.5 15 12l-5.5 5.5", dir: true },
  "arrow-left": { d: "M19 12H5M11 6l-6 6 6 6", dir: true },
  leaf: { d: "M12 20.5V11M12 13.5C7 13.5 4 10.5 4 5.5c5 0 8 3 8 8ZM12 10c4-1 6-4 6-8-4 0-6 3-6 8Z" },
  layers: { d: "M12 3.6 20.4 8 12 12.4 3.6 8 12 3.6ZM3.6 12.4 12 16.8l8.4-4.4M3.6 16.8 12 21.2l8.4-4.4" },

  // AI identity: a four-point sparkle, filled to match the companion orb.
  spark: {
    filled: true,
    extra: <path d="M12 3c.9 4.7 3.4 7.2 8.1 8.1-4.7.9-7.2 3.4-8.1 8.1-.9-4.7-3.4-7.2-8.1-8.1 4.7-.9 7.2-3.4 8.1-8.1Z" />,
  },

  // Ask: a speech bubble. Stroked, like the rest of the line family.
  ask: { d: "M19.6 7.4a2.6 2.6 0 0 0-2.6-2.6H7a2.6 2.6 0 0 0-2.6 2.6v5.6A2.6 2.6 0 0 0 7 15.6h1.2v3.2l4.2-3.2h4.6a2.6 2.6 0 0 0 2.6-2.6V7.4Z" },

  // XP: a bolt — energy earned, distinct from the achievement trophy.
  bolt: { d: "M13.4 3 6.6 13.2h4.4l-.8 7.8 6.8-10.2h-4.4l.8-7.8Z" },

  // Next step: a directional arrow, mirrored in RTL by the shared data-dir rule.
  "arrow-right": { d: "M5 12h13.5M12.2 5.9l6.3 6.1-6.3 6.1", dir: true },
};

export function Icon({
  name,
  size = 20,
  className,
  ...rest
}: { name: IconName; size?: IconSize } & SVGProps<SVGSVGElement>) {
  const spec = PATHS[name];
  return (
    <svg
      aria-hidden="true"
      className={className}
      data-dir={spec.dir ? "" : undefined}
      focusable="false"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      {...(spec.filled ? FILLED : strokeProps())}
      {...rest}
    >
      {spec.d ? <path d={spec.d} /> : null}
      {spec.extra}
    </svg>
  );
}
