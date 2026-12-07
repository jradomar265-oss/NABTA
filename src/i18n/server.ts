// Server only: next/headers cannot be imported into a Client Component.
import { cookies, headers } from "next/headers";
import { cache } from "react";

import { LOCALE_COOKIE, isLocale, localeFromHeader, type Locale } from "./config";
import { pick, type Catalogue, type MessageTree } from "./define";
import { formatter } from "./format";

/**
 * The interface language for this request: the cookie the user chose, else the browser's
 * Accept-Language. Works in Server Components, Server Actions and Route Handlers.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  return localeFromHeader((await headers()).get("accept-language"));
});

/** One catalogue in the request's language, plus formatters bound to it. */
export async function getI18n<T extends MessageTree>(catalogue: Catalogue<T>) {
  const locale = await getLocale();
  return { locale, m: pick(catalogue, locale), fmt: formatter(locale) };
}

export async function getMessages<T extends MessageTree>(catalogue: Catalogue<T>) {
  return pick(catalogue, await getLocale());
}
