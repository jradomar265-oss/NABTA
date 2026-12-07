import type { Locale } from "@/i18n/config";
import { pick } from "@/i18n/define";
import { schoolActions } from "@/i18n/messages/school-actions";

type RuleKey = keyof typeof schoolActions.en.dbErrors;

/**
 * Turns the plan rules of migration 054 into something a person can act on.
 * The first value is a substring of the database error (English, never translated);
 * the second names the sentence in the school-actions catalogue.
 */
const RULES: [string, RuleKey][] = [
  ["limit: teachers in class", "teachersInClass"],
  ["limit: students in class", "studentsInClass"],
  ["limit: teachers", "teachers"],
  ["limit: classes", "classes"],
  ["no active plan", "noActivePlan"],
  ["over its plan limits", "overLimits"],
  ["does not include this feature", "notIncluded"],
  ["class is archived", "classArchived"],
  ["last active Owner", "lastOwner"],
];

/** `fallback` is already in the caller's language; `locale` picks the language of a matched rule. */
export function schoolError(error: { message: string }, fallback: string, locale: Locale = "en") {
  const key = RULES.find(([rule]) => error.message.includes(rule))?.[1];
  return key ? pick(schoolActions, locale).dbErrors[key] : fallback;
}
