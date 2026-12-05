/** Turns the plan rules of migration 054 into something a person can act on. */
const RULES: [string, string][] = [
  ["limit: teachers in class", "This class has the most teachers your plan allows."],
  ["limit: students in class", "This class is full. Your plan does not allow more students in one class."],
  ["limit: teachers", "Your school has the most teachers its plan allows."],
  ["limit: classes", "Your school has the most classes its plan allows. Archive one, or move to a larger plan."],
  ["no active plan", "Your school has no active plan, so nobody new can be added. Existing members keep their access."],
  ["does not include this feature", "Your school's plan does not include this."],
  ["class is archived", "That class is archived."],
  ["last active Owner", "The last active Owner cannot be removed."],
];

export function schoolError(error: { message: string }, fallback: string) {
  return RULES.find(([rule]) => error.message.includes(rule))?.[1] ?? fallback;
}