import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { Icon } from "@/components/ui/icon";

/**
 * NABTA UI primitives — Phase 1.
 *
 * All primitives are server components: no hooks, no client state. Interactivity
 * stays in the existing server actions (forms) and the two existing client
 * components. Directional utilities are logical (ps/pe, ms/me, text-start) so the
 * same markup works under dir="rtl".
 */

type Href = ComponentProps<typeof Link>["href"];

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ buttons */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "lime" | "soft";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 font-semibold rounded-md transition-colors " +
  "disabled:cursor-not-allowed disabled:opacity-55 select-none";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 shadow-soft",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-surface-muted",
  ghost: "bg-transparent text-brand-700 hover:bg-brand-50",
  danger: "bg-danger-500 text-white hover:bg-danger-700",
  lime: "bg-lime-500 text-forest-900 hover:bg-lime-600 shadow-lift",
  soft: "bg-surface-muted text-ink-soft hover:bg-mint-100",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3 text-sm",
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-13 px-6 text-base",
};

export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...rest
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button className={buttonClasses(variant, size, className)} type={type} {...rest} />;
}

export function LinkButton({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: { href: Href; variant?: ButtonVariant; size?: ButtonSize; className?: string; children: ReactNode } & Omit<
  ComponentProps<typeof Link>,
  "href" | "className" | "children"
>) {
  return (
    <Link className={buttonClasses(variant, size, className)} href={href} {...rest}>
      {children}
    </Link>
  );
}

/* -------------------------------------------------------------------- cards */

export function Card({
  className,
  children,
  as: Tag = "div",
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "article" | "li";
}) {
  return (
    <Tag className={cx("rounded-xl border border-line bg-surface shadow-soft", className)}>{children}</Tag>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="t-micro text-brand-500">{eyebrow}</p>
        ) : null}
        <h2 className="t-section mt-1">{title}</h2>
        {description ? (
          <p className="t-body mt-1 max-w-2xl">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ badges  */

type Tone = "neutral" | "brand" | "fresh" | "amber" | "turquoise" | "danger" | "lime";

const TONE_SOFT: Record<Tone, string> = {
  neutral: "bg-surface-muted text-ink-soft",
  brand: "bg-brand-50 text-brand-700",
  fresh: "bg-fresh-50 text-fresh-600",
  amber: "bg-amber-50 text-amber-700",
  turquoise: "bg-turquoise-50 text-turquoise-700",
  danger: "bg-danger-50 text-danger-700",
  lime: "bg-lime-50 text-forest-800",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold",
        TONE_SOFT[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------------------------------------------------------------- progress  */

const TONE_BAR: Record<Tone, string> = {
  neutral: "bg-ink-muted",
  brand: "bg-brand-600",
  fresh: "bg-fresh-500",
  amber: "bg-amber-500",
  turquoise: "bg-turquoise-500",
  danger: "bg-danger-500",
  lime: "bg-lime-600",
};

export function ProgressBar({
  value,
  tone = "fresh",
  label,
  valueLabel,
  className,
}: {
  value: number;
  tone?: Tone;
  label?: string;
  valueLabel?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cx("w-full", className)}>
      {label || valueLabel ? (
        <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink-muted">
          <span>{label}</span>
          <span>{valueLabel}</span>
        </div>
      ) : null}
      <div
        aria-label={label ?? "Progress"}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={pct}
        className="h-2.5 w-full overflow-hidden rounded-full bg-line"
        role="progressbar"
      >
        <div className={cx("h-full rounded-full transition-[width]", TONE_BAR[tone])} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function XPMeter({
  xp,
  level,
  xpPerLevel = 100,
  tone = "gold",
  className,
}: {
  xp: number;
  level: number;
  xpPerLevel?: number;
  tone?: "gold" | "lime";
  className?: string;
}) {
  const safeXp = Math.max(0, xp);
  const into = safeXp % xpPerLevel;
  const toNext = xpPerLevel - into;
  return (
    <div className={cx("flex items-center gap-3 rounded-full border bg-surface px-3 py-1.5", tone === "lime" ? "border-lime-400/50" : "border-line", className)}>
      <span aria-hidden="true" className={cx("grid size-7 place-items-center rounded-full text-xs font-bold", tone === "lime" ? "bg-lime-50 text-forest-800" : "bg-amber-50 text-amber-700")}>
        <Icon name="bolt" size={16} />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-bold leading-tight text-ink">{safeXp} XP</p>
        <p className="text-[11px] leading-tight text-ink-muted">
          Level {level} · {toNext} to next
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ avatar  */

export function Avatar({
  name,
  size = 40,
  tone = "brand",
  className,
}: {
  name: string;
  size?: number;
  tone?: Tone;
  className?: string;
}) {
  const initial = (name.trim()[0] ?? "N").toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid shrink-0 place-items-center rounded-full font-bold",
        tone === "brand" ? "bg-brand-600 text-white" : tone === "lime" ? "bg-lime-500 text-forest-900" : TONE_SOFT[tone],
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  );
}

/* ------------------------------------------------------------------- stats  */

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-md bg-surface-muted px-3 py-3 text-center">
      <p className="text-lg font-bold leading-tight text-ink">{value}</p>
      <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      {hint ? <p className="mt-1 text-[11px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------- empty states */

export function EmptyState({
  title,
  description,
  action,
  icon = "✦",
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: string;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center rounded-lg border border-dashed border-line-strong bg-surface/60 px-6 py-10 text-center",
        className,
      )}
    >
      <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-brand-50 text-xl text-brand-500">
        {icon}
      </span>
      <h3 className="mt-4 text-base font-bold text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-md text-sm leading-6 text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ alerts  */

const ALERT_TONE: Record<"info" | "success" | "error", string> = {
  info: "border-turquoise-300 bg-turquoise-50 text-turquoise-700",
  success: "border-fresh-200 bg-fresh-50 text-fresh-600",
  error: "border-danger-500/30 bg-danger-50 text-danger-700",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "success" | "error";
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx("rounded-md border px-4 py-3 text-sm leading-6", ALERT_TONE[tone], className)}
      role={tone === "error" ? "alert" : "status"}
    >
      {title ? <p className="font-bold">{title}</p> : null}
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------- loading  */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx("animate-pulse rounded-md bg-surface-muted", className)} />;
}

/* ------------------------------------------------------------------- forms  */

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("block", className)}>
      <label className="block text-sm font-semibold text-ink" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="mt-2">{children}</div>
      {hint && !error ? <p className="mt-1.5 text-xs text-ink-muted">{hint}</p> : null}
      {error ? (
        <p className="mt-1.5 text-xs font-semibold text-danger-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const inputClasses =
  "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink " +
  "placeholder:text-ink-muted focus:border-turquoise-500 focus:outline-none";

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cx(inputClasses, className)} {...rest} />;
}

/* ------------------------------------------------------------------- misc   */

export function Divider({ className }: { className?: string }) {
  return <hr className={cx("border-0 border-t border-line", className)} />;
}

/** Link-based tabs so tab state stays server-rendered (search params / routes). */
export function TabLinks({
  items,
  activeHref,
  className,
}: {
  items: Array<{ href: Href; label: string }>;
  activeHref: string;
  className?: string;
}) {
  return (
    <nav
      aria-label="Sections"
      className={cx("flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1", className)}
    >
      {items.map((item) => {
        const active = item.href === activeHref;
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={cx(
              "shrink-0 rounded-md px-3 py-2 text-sm font-semibold transition-colors",
              active ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-surface-muted",
            )}
            href={item.href}
            key={String(item.href)}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
