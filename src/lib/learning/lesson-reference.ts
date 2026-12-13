export type ReferenceLesson = {
  assignmentId: string;
  lessonId: string;
  title: string;
};

export type LessonReferenceResult =
  | { status: "none"; question: string }
  | {
      status: "resolved";
      lesson: ReferenceLesson;
      question: string;
      referencedTitle: string;
    }
  | { status: "not_found"; question: string; referencedTitle: string }
  | { status: "ambiguous"; question: string; referencedTitle: string };

/**
 * Keeps the referenced lesson title in the question sent to the companion.
 *
 * A bare "Help me understand @Food chains..." resolves to "Help me understand",
 * which has no topic words for a grounded answer. The title is appended as
 * context so the companion can still ground the answer in the referenced lesson.
 */
export function questionWithReferencedLesson(question: string, lessonTitle: string): string {
  const cleaned = question.trim();
  return cleaned.length >= 3
    ? `${cleaned} (Referenced lesson: ${lessonTitle})`
    : `Explain the lesson "${lessonTitle}"`;
}

function isBoundary(value: string | undefined): boolean {
  return value === undefined || !/[\p{L}\p{N}]/u.test(value);
}

/**
 * Resolves `@Lesson Name` against lessons the caller has already been authorized
 * to see. The title is matched case-insensitively, longest first, with a word
 * boundary after the title. The caller must still treat the returned lesson as
 * untrusted until the database/action checks its authorization.
 */
export function resolveLessonReference(
  question: string,
  lessons: ReferenceLesson[],
): LessonReferenceResult {
  const at = question.indexOf("@");
  if (at === -1) return { status: "none", question };

  const after = question.slice(at + 1);
  const candidates: ReferenceLesson[] = [];
  for (const lesson of lessons) {
    const title = lesson.title.trim();
    if (!title) continue;
    if (after.toLowerCase().startsWith(title.toLowerCase())) {
      if (isBoundary(after.charAt(title.length))) candidates.push(lesson);
    }
  }

  if (candidates.length === 0) {
    const raw = after.split(/[.!?,;\n]/)[0]?.trim() ?? "";
    return { status: "not_found", question, referencedTitle: raw.slice(0, 120) };
  }

  candidates.sort((left, right) => right.title.length - left.title.length);
  const longest = candidates[0];
  const sameLength = candidates.filter((candidate) => candidate.title.length === longest.title.length);
  if (sameLength.length > 1) {
    return { status: "ambiguous", question, referencedTitle: longest.title };
  }

  const matched = question.slice(at, at + 1 + longest.title.length);
  return {
    status: "resolved",
    lesson: longest,
    referencedTitle: longest.title,
    question: question.replace(matched, "").replace(/\s+/g, " ").trim(),
  };
}
