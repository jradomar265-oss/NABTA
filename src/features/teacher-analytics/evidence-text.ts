import type { Locale } from "@/i18n/config";
import type { Plural } from "@/i18n/define";
import { fill, plural } from "@/i18n/format";
import { teacherEvidence } from "@/i18n/messages/teacher-evidence";

/**
 * Localizes an evidence sentence that pure library code wrote in English (and that is often
 * stored with a record). The library text stays the English source of truth; this matches it
 * against the templates in teacher-evidence.ts and returns the Arabic template filled with the
 * same values. Text that matches no template (AI-written text, teacher edits) is returned as is.
 */

type Template = string | Plural;
type Compiled = { key: string; pattern: RegExp; slots: string[] };

const NUMBER_SLOTS = new Set(["n", "m", "a", "b", "min", "max", "improved", "lower"]);
const TOKEN_SLOTS = new Set(["kind", "before", "after", "label", "area"]);
const NESTED_SLOTS = new Set(["detail"]);

const en = teacherEvidence.en.templates as Record<string, Template>;
const ar = teacherEvidence.ar.templates as Record<string, Template>;

/** English token text -> Arabic token text. */
const TOKENS = new Map(
  Object.entries(teacherEvidence.en.tokens).map(([key, value]) => [value, (teacherEvidence.ar.tokens as Record<string, string>)[key]]),
);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function compile(key: string, template: string): Compiled {
  const slots: string[] = [];
  const source = template
    .split(/(\{\w+\})/)
    .map((part) => {
      const slot = /^\{(\w+)\}$/.exec(part)?.[1];
      if (!slot) return escape(part);
      slots.push(slot);
      return NUMBER_SLOTS.has(slot) ? "(\\d+)" : "(.+?)";
    })
    .join("");
  return { key, pattern: new RegExp(`^${source}$`), slots };
}

const COMPILED: Compiled[] = Object.entries(en).flatMap(([key, template]) =>
  typeof template === "string"
    ? [compile(key, template)]
    : [...new Set([template.one, template.other])].map((form) => compile(key, form)),
);

export function localizeEvidence(text: string, locale: Locale): string {
  if (locale === "en" || !text) return text;
  const trimmed = text.trim();
  for (const { key, pattern, slots } of COMPILED) {
    const match = pattern.exec(trimmed);
    if (!match) continue;
    const vars: Record<string, string> = {};
    let usable = true;
    slots.forEach((slot, index) => {
      const value = match[index + 1];
      if (TOKEN_SLOTS.has(slot)) {
        const token = TOKENS.get(value);
        if (token === undefined) usable = false;
        else vars[slot] = token;
      } else if (NESTED_SLOTS.has(slot)) {
        vars[slot] = localizeEvidence(value, locale);
      } else {
        vars[slot] = value;
      }
    });
    if (!usable) continue;
    const target = ar[key];
    return typeof target === "string" ? fill(target, vars) : plural(locale, target, Number(vars.n ?? 0), vars);
  }
  return text;
}

/** One assessment-kind or question-kind word, as the library writes it. */
export function localizeEvidenceToken(token: string, locale: Locale): string {
  if (locale === "en") return token;
  return TOKENS.get(token) ?? token;
}
