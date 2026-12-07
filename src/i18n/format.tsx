import { Fragment, type ReactNode } from "react";

import { intlLocale, type Locale } from "./config";
import type { Plural } from "./define";

type Vars = Record<string, string | number>;

/** Fills {name} placeholders. Unknown placeholders are left as they are, so a gap is visible. */
export function fill(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/** Chooses the plural form for n (CLDR rules), then fills {n} with the localized number. */
export function plural(locale: Locale, forms: Plural, n: number, vars: Vars = {}): string {
  const category = new Intl.PluralRules(intlLocale(locale)).select(n) as keyof Plural;
  const template = (forms as Record<string, string | undefined>)[category] ?? forms.other;
  return fill(template, { n: formatNumber(locale, n), ...vars });
}

/**
 * Fills a sentence that contains markup, such as "Read the <link>guide</link> first."
 * Each tag name maps to a function that wraps its text; {name} placeholders are filled too.
 */
export function rich(template: string, tags: Record<string, (chunk: ReactNode) => ReactNode>, vars: Vars = {}): ReactNode {
  const text = fill(template, vars);
  const parts: ReactNode[] = [];
  const pattern = /<(\w+)>(.*?)<\/\1>/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const wrap = tags[match[1]];
    parts.push(<Fragment key={match.index}>{wrap ? wrap(match[2]) : match[2]}</Fragment>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export const formatNumber = (locale: Locale, n: number, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(intlLocale(locale), options).format(n);

/** 0.42 → "42%" (en) or "42٪" (ar). */
export const formatPercent = (locale: Locale, ratio: number, digits = 0) =>
  new Intl.NumberFormat(intlLocale(locale), { style: "percent", maximumFractionDigits: digits }).format(ratio);

/** An already-rounded whole percentage such as 42 → "42%". */
export const formatPercentValue = (locale: Locale, value: number) => formatPercent(locale, value / 100);

export const formatCurrency = (locale: Locale, amount: number, currency = "USD") =>
  new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);

type DateInput = string | number | Date;
const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value));

/** "6 Dec 2026" / "6 ديسمبر 2026". */
export const formatDate = (locale: Locale, value: DateInput, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  new Intl.DateTimeFormat(intlLocale(locale), options).format(toDate(value));

/** "6 Dec 2026, 14:05". */
export const formatDateTime = (locale: Locale, value: DateInput) =>
  formatDate(locale, value, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** "3 days ago", "in 2 hours". */
export function formatRelative(locale: Locale, value: DateInput, now: DateInput) {
  const seconds = (toDate(value).getTime() - toDate(now).getTime()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31_536_000], ["month", 2_592_000], ["week", 604_800], ["day", 86_400], ["hour", 3_600], ["minute", 60]];
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  return rtf.format(Math.round(seconds), "second");
}

/** A list joined the way the language does it: "A, B and C" / "A وB وC". */
export const formatList = (locale: Locale, items: string[], type: "conjunction" | "disjunction" = "conjunction") =>
  new Intl.ListFormat(intlLocale(locale), { type }).format(items);

/** Everything above bound to one locale, so components call fmt.date(x) instead of passing the locale around. */
export function formatter(locale: Locale) {
  return {
    locale,
    fill,
    plural: (forms: Plural, n: number, vars?: Vars) => plural(locale, forms, n, vars),
    rich: (template: string, tags: Record<string, (chunk: ReactNode) => ReactNode>, vars?: Vars) => rich(template, tags, vars),
    number: (n: number, options?: Intl.NumberFormatOptions) => formatNumber(locale, n, options),
    percent: (ratio: number, digits?: number) => formatPercent(locale, ratio, digits),
    percentValue: (value: number) => formatPercentValue(locale, value),
    currency: (amount: number, currency?: string) => formatCurrency(locale, amount, currency),
    date: (value: DateInput, options?: Intl.DateTimeFormatOptions) => formatDate(locale, value, options),
    dateTime: (value: DateInput) => formatDateTime(locale, value),
    relative: (value: DateInput, now: DateInput) => formatRelative(locale, value, now),
    list: (items: string[], type?: "conjunction" | "disjunction") => formatList(locale, items, type),
  };
}
export type Formatter = ReturnType<typeof formatter>;
