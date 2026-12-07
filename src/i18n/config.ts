/**
 * Interface languages. The UI language is separate from a lesson's own content language:
 * a teacher may use the Arabic interface to manage an English lesson.
 */
export const LOCALES = ["en", "ar"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Browser cookie holding the chosen language (no database column, by decision of 2026-12-06). */
export const LOCALE_COOKIE = "nabta_locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const isLocale = (value: unknown): value is Locale => value === "en" || value === "ar";
export const dirOf = (locale: Locale) => (locale === "ar" ? "rtl" : "ltr");

/**
 * The Intl locale used for numbers and dates. Arabic keeps Latin digits (0-9) so scores,
 * join codes, emails and English terms read the same in both languages and copy cleanly.
 */
export const intlLocale = (locale: Locale) => (locale === "ar" ? "ar-u-nu-latn" : "en-GB");

/** Names shown in the language switcher, each in its own language. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", ar: "العربية" };

/** Picks the first supported language from an Accept-Language header. */
export function localeFromHeader(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { tag: tag.toLowerCase(), q: q ? Number(q.trim().slice(2)) || 0 : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of ranked) {
    const base = tag.split("-")[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}
