/**
 * Lines up a generated question's notes on its wrong options ("misconceptions") with
 * its options, before the question is validated.
 *
 * The notes are optional and shown to the teacher only. Models often return one note
 * too few (nothing for the correct option) or a note on the correct option. Rejecting
 * the whole question set for that failed real generations in production (Dec 2026), so:
 *   - one note per wrong option, in order: an empty note is inserted for the correct one;
 *   - a note on the correct option: replaced by "";
 *   - anything else that does not line up (wrong count, a wrong option without a real
 *     note, not a list of strings): the notes are dropped, never moved to other options.
 * The question itself is never changed.
 */
export function alignMisconceptions(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  const question = value as Record<string, unknown>;
  if (!("misconceptions" in question) || question.misconceptions === undefined) return value;

  const drop = () => {
    const rest = { ...question };
    delete rest.misconceptions;
    return rest;
  };

  const { misconceptions, options, correctIndex } = question;
  if (
    !Array.isArray(misconceptions) ||
    !misconceptions.every((note) => typeof note === "string") ||
    !Array.isArray(options) ||
    typeof correctIndex !== "number" ||
    !Number.isInteger(correctIndex) ||
    correctIndex < 0 ||
    correctIndex >= options.length
  ) {
    return drop();
  }

  let notes = (misconceptions as string[]).map((note) => note.trim());
  if (notes.length === options.length - 1) {
    notes = [...notes.slice(0, correctIndex), "", ...notes.slice(correctIndex)];
  }
  if (notes.length !== options.length) return drop();

  notes = notes.map((note, index) => (index === correctIndex ? "" : note));
  if (notes.some((note, index) => index !== correctIndex && (note.length < 5 || note.length > 200))) return drop();

  return { ...question, misconceptions: notes };
}
