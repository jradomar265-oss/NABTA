"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { DEFAULT_LOCALE, type Locale } from "./config";
import { pick, type Catalogue, type MessageTree } from "./define";
import { formatter } from "./format";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** Set once in the root layout from the server's getLocale(). */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);

/** One catalogue in the current language, plus formatters, for Client Components. */
export function useI18n<T extends MessageTree>(catalogue: Catalogue<T>) {
  const locale = useLocale();
  return useMemo(() => ({ locale, m: pick(catalogue, locale), fmt: formatter(locale) }), [catalogue, locale]);
}

export const useMessages = <T extends MessageTree>(catalogue: Catalogue<T>) => useI18n(catalogue).m;
