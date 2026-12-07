"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { setLocale } from "@/app/actions/locale";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { LOCALE_NAMES, dirOf, type Locale } from "@/i18n/config";
import { common } from "@/i18n/messages/common";

/**
 * One button that switches to the other language, named in that language ("العربية" / "English")
 * so a reader of either language can find it. The cookie is set on the server and the page
 * re-renders in place: no full reload, scroll position and form state are kept.
 */
export function LanguageSwitcher({ tone = "light", className, compact = false }: { tone?: "light" | "dark"; className?: string; compact?: boolean }) {
  const { locale, m } = useI18n(common);
  const router = useRouter();
  const [pending, start] = useTransition();
  const other: Locale = locale === "ar" ? "en" : "ar";

  const change = () =>
    start(async () => {
      await setLocale(other);
      document.documentElement.lang = other;
      document.documentElement.dir = dirOf(other);
      router.refresh();
    });

  return (
    <button
      aria-busy={pending || undefined}
      aria-label={m.language.switchTo}
      className={cx(
        "press inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-60",
        tone === "dark" ? "text-white/85 hover:bg-white/8 hover:text-white" : "border border-line-strong text-ink-soft hover:bg-mint-50",
        className,
      )}
      disabled={pending}
      onClick={change}
      title={m.language.switchTo}
      type="button"
    >
      <Icon name="globe" size={20} />
      <span aria-hidden="true" className={compact ? "hidden sm:inline" : undefined} lang={other}>{LOCALE_NAMES[other]}</span>
    </button>
  );
}
