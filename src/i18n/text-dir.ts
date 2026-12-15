/**
 * Reading direction for text the teacher or the model wrote, which need not match the
 * interface language.
 *
 * In a right-to-left page the browser mirrors "<" and ">", and moves the punctuation of an
 * English sentence. A student then reads the opposite of the stored answer. So this text
 * carries its own direction: that of its first letter. Text with no letters ("<", "3/4")
 * has none of its own and takes `fallback`; for an answer option that is the direction of
 * its question, because the symbol is read inside the question's expression.
 */
export type TextDir = "ltr" | "rtl";

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

export function textDir(text: string | null | undefined, fallback: TextDir = "ltr"): TextDir {
  const letter = /\p{L}/u.exec(text ?? "")?.[0];
  if (!letter) return fallback;
  return RTL.test(letter) ? "rtl" : "ltr";
}

export function optionDir(option: string | null | undefined, prompt: string): TextDir {
  return textDir(option, textDir(prompt));
}

/** The same, for places that take plain text only, such as <option>: Unicode isolates. */
export function isolate(text: string, dir: TextDir): string {
  return `${dir === "rtl" ? "⁧" : "⁦"}${text}⁩`;
}
