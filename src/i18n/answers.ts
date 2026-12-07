import type { Locale } from "./config";
import { pick } from "./define";
import { common } from "./messages/common";

/**
 * The words shown for an answer option. True/false questions store the options as
 * ["True", "False"] (the generator and checker contract), and answers are submitted by
 * index, so only the displayed word changes. Any other option is the teacher's or the
 * model's own text and is shown as written.
 */
export function displayOption(option: string, locale: Locale): string {
  if (locale === "en") return option;
  const words = pick(common, locale).answers;
  if (option === "True") return words.true;
  if (option === "False") return words.false;
  return option;
}
