import type { Locale } from "./config";

/**
 * Message catalogues. Each area of the app has one module in src/i18n/messages that holds
 * both languages side by side:
 *
 *   export const studentHome = defineMessages({
 *     en: { title: "My world", lessons: { one: "{n} lesson", other: "{n} lessons" } },
 *     ar: { title: "عالمي", lessons: { zero: "لا دروس", one: "درس واحد", two: "درسان", few: "{n} دروس", many: "{n} درسًا", other: "{n} درس" } },
 *   });
 *
 * The Arabic object must have exactly the English keys (TypeScript checks this), and every
 * English plural becomes a full six-form Arabic plural, so Arabic grammar is never guessed.
 */

/** English plural forms. */
export type PluralEn = { one: string; other: string };
/** Arabic plural forms (CLDR): all six are required. */
export type PluralAr = { zero: string; one: string; two: string; few: string; many: string; other: string };
export type Plural = PluralEn | PluralAr;

export type MessageTree = { [key: string]: string | PluralEn | MessageTree };

/** The Arabic shape of an English catalogue: same keys, any strings, six-form plurals. */
export type ArabicOf<T> = {
  [K in keyof T]: T[K] extends string ? string : T[K] extends PluralEn ? PluralAr : ArabicOf<T[K]>;
};

/** What a component receives: the English shape, with plurals that may be either form. */
export type Messages<T> = {
  [K in keyof T]: T[K] extends string ? string : T[K] extends PluralEn ? Plural : Messages<T[K]>;
};

export type Catalogue<T extends MessageTree> = { en: T; ar: ArabicOf<T> };

export function defineMessages<const T extends MessageTree>(catalogue: { en: T; ar: ArabicOf<Widen<T>> }): Catalogue<Widen<T>> {
  return catalogue as unknown as Catalogue<Widen<T>>;
}

/** Turns string literal types into string, so the English text is not part of the type. */
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : T[K] extends PluralEn ? PluralEn : Widen<T[K]> };

export function pick<T extends MessageTree>(catalogue: Catalogue<T>, locale: Locale): Messages<T> {
  return (locale === "ar" ? catalogue.ar : catalogue.en) as unknown as Messages<T>;
}
