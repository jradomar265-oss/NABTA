/**
 * Output language for AI-generated text.
 *
 * Decision of 2026-12-06 (revised the same day): lesson material is never translated.
 * Everything the model writes from a lesson (objectives, questions, practice, interventions,
 * teacher reports, follow-up agent text) is in the lesson's own language, found with
 * `contentLanguage(lessonText)`. The study buddy answers in the language of the student's
 * question. Only the NABTA interface (labels, notices, error messages) follows the
 * interface language. JSON keys, enum values, identifiers, fixed values such as
 * "True"/"False" and quotes copied from the lesson are never translated.
 *
 * `Locale` here is the same union as `Locale` in `@/i18n/config`. It is declared again
 * because the offline check build (scripts/ai/tsconfig.check.json) compiles only
 * `src/lib`, so this layer cannot import from `src/i18n`. The two types are identical,
 * so the value from `getLocale()` passes straight in.
 */
export type Locale = "en" | "ar";

export const DEFAULT_OUTPUT_LOCALE: Locale = "en";

export const isArabic = (locale: Locale | null | undefined): boolean => locale === "ar";

/** Normalises an untrusted value to a supported output language (English when unknown). */
export const outputLocale = (value: unknown): Locale => (value === "ar" ? "ar" : "en");

const ARABIC_LETTER = /[ء-يٱ-ۓۺ-ۿ]/g;
const LATIN_LETTER = /[A-Za-z]/g;

/**
 * The language a text is written in, as far as NABTA supports: Arabic when Arabic letters
 * outnumber Latin letters, English otherwise (also for empty text). Numbers, symbols and
 * formulas count for neither, so "حل المعادلة 2x + 3 = 7" is Arabic and a chemistry lesson
 * in English with a few Arabic words stays English. Pass every piece of lesson text that is
 * at hand (title, content, objectives); more text gives a steadier answer.
 */
export function contentLanguage(...texts: Array<string | null | undefined>): Locale {
  const text = texts.filter(Boolean).join("\n");
  const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
  const latin = text.match(LATIN_LETTER)?.length ?? 0;
  return arabic > 0 && arabic >= latin ? "ar" : "en";
}

/** Both languages side by side, for text this layer must write itself (mock output, notices). */
export type Bilingual<T> = { en: T; ar: T };

export const pickLanguage = <T>(table: Bilingual<T>, locale: Locale | null | undefined): T =>
  locale === "ar" ? table.ar : table.en;

const LANGUAGE_RULE: Bilingual<string> = {
  en: "Output language: write every sentence meant for people in English, even when the lesson or the request is written in another language. Keep JSON keys, enum values, identifiers and every fixed value this prompt specifies exactly as given.", // i18n-ignore
  ar: "Output language: write every sentence meant for people in Arabic (Modern Standard Arabic, suitable for school students and teachers), even when the lesson or the request is written in another language. Write numbers with Western digits (0-9). Keep JSON keys, enum values, identifiers and every fixed value this prompt specifies (for example \"True\" and \"False\") in English, exactly as given.",
};

const QUOTE_RULE = "Text you copy from the lesson as a quote or as evidence stays exactly as written, in the lesson's own language; do not translate quotes.";

/**
 * The one line every prompt builder appends so the model writes in the requester's
 * interface language. `lessonQuotes` adds the rule that copied lesson text stays verbatim.
 */
export function outputLanguageInstruction(locale: Locale = DEFAULT_OUTPUT_LOCALE, options: { lessonQuotes?: boolean } = {}): string {
  const rule = pickLanguage(LANGUAGE_RULE, locale);
  return options.lessonQuotes ? `${rule} ${QUOTE_RULE}` : rule;
}

/**
 * Arabic options whose meaning depends on their place among the others ("all of the
 * above", "both", "none of these"). The English check (`above|below|both|all of|none of`)
 * stays where it is; this one is added beside it so Arabic options are not shuffled either.
 */
export const ARABIC_ORDER_DEPENDENT_OPTION = /ما سبق|مما سبق|ما يلي|مما يلي|أعلاه|أدناه|كلاهما|كلتاهما|كلا (?:الخيارين|الإجابتين)|(?:جميع|كل) (?:الخيارات|الإجابات)|لا شيء مما|ولا واحد/;

const ARABIC_INDIC = /[٠-٩۰-۹]/g;

/** Arabic-Indic and Persian digits to 0-9, so number checks work whatever digits a model used. */
export function toLatinDigits(text: string): string {
  return text.replace(ARABIC_INDIC, (digit) => String((digit.charCodeAt(0) & 0xf) % 10));
}
