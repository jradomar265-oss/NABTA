/**
 * C2 — classroom-scoped evidence attribution.
 *
 * A submission belongs to a classroom only when both are true:
 *   1. its assessment belongs to a lesson assigned to that classroom; and
 *   2. its student is a member of that classroom.
 *
 * Submissions are stored without a classroom_id, so this pure helper makes the
 * composite relationship explicit and testable. Ambiguous or inconsistent rows
 * fail closed; non-member submissions are excluded (the normal shared-lesson case).
 */

export type ClassroomEvidenceAssessment = {
  id: string;
  lessonId: string;
};

export type ClassroomEvidenceSubmission = {
  id: string;
  studentId: string;
  assessmentId: string;
};

export type ClassroomEvidenceScopeInput = {
  classroomId: string;
  lessonIds: readonly string[];
  memberStudentIds: readonly string[];
  assessments: readonly ClassroomEvidenceAssessment[];
  submissions: readonly ClassroomEvidenceSubmission[];
};

export type ClassroomEvidenceScopeResult =
  | {
      ok: true;
      classroomId: string;
      assessmentIds: string[];
      memberStudentIds: string[];
      submissions: ClassroomEvidenceSubmission[];
      excludedNonMemberSubmissions: number;
    }
  | { ok: false; reason: string };

function uniqueNonEmpty(values: readonly string[]): string[] | null {
  const cleaned = values.map((value) => value.trim());
  if (cleaned.some((value) => value.length === 0)) return null;
  return [...new Set(cleaned)];
}

/**
 * Validates the composite classroom→lesson→assessment→submission relationship and
 * returns only submissions that can be attributed to this classroom.
 */
export function scopeEvidenceToClassroom(input: ClassroomEvidenceScopeInput): ClassroomEvidenceScopeResult {
  const classroomId = input.classroomId?.trim();
  if (!classroomId) return { ok: false, reason: "The classroom id is missing." }; // i18n-ignore (internal reason, not shown to users)

  const lessonIds = uniqueNonEmpty(input.lessonIds);
  if (!lessonIds) return { ok: false, reason: "The classroom has an invalid lesson assignment." }; // i18n-ignore (internal reason, not shown to users)
  const lessonSet = new Set(lessonIds);

  const memberStudentIds = uniqueNonEmpty(input.memberStudentIds);
  if (!memberStudentIds) return { ok: false, reason: "The classroom has an invalid student membership." }; // i18n-ignore (internal reason, not shown to users)
  const memberSet = new Set(memberStudentIds);

  const assessmentIds: string[] = [];
  const assessmentById = new Map<string, ClassroomEvidenceAssessment>();
  for (const assessment of input.assessments) {
    const id = assessment.id?.trim();
    const lessonId = assessment.lessonId?.trim();
    if (!id || !lessonId) return { ok: false, reason: "An assessment has a missing identity or lesson." }; // i18n-ignore (internal reason, not shown to users)
    if (!lessonSet.has(lessonId)) {
      return { ok: false, reason: "An assessment is not attached to a lesson assigned to this classroom." }; // i18n-ignore (internal reason, not shown to users)
    }
    if (assessmentById.has(id)) return { ok: false, reason: "An assessment is duplicated in the evidence set." }; // i18n-ignore (internal reason, not shown to users)
    assessmentById.set(id, { id, lessonId });
    assessmentIds.push(id);
  }

  const seenSubmissionIds = new Set<string>();
  const submissions: ClassroomEvidenceSubmission[] = [];
  let excludedNonMemberSubmissions = 0;

  for (const submission of input.submissions) {
    const id = submission.id?.trim();
    const studentId = submission.studentId?.trim();
    const assessmentId = submission.assessmentId?.trim();
    if (!id || !studentId || !assessmentId) {
      return { ok: false, reason: "A submission has a missing identity, student or assessment." }; // i18n-ignore (internal reason, not shown to users)
    }
    if (seenSubmissionIds.has(id)) return { ok: false, reason: "A submission is duplicated in the evidence set." }; // i18n-ignore (internal reason, not shown to users)
    seenSubmissionIds.add(id);

    if (!assessmentById.has(assessmentId)) {
      return { ok: false, reason: "A submission references an assessment outside this classroom's evidence set." }; // i18n-ignore (internal reason, not shown to users)
    }

    if (!memberSet.has(studentId)) {
      // Another classroom may share the lesson; its students are not evidence here.
      excludedNonMemberSubmissions += 1;
      continue;
    }
    submissions.push({ id, studentId, assessmentId });
  }

  return {
    ok: true,
    classroomId,
    assessmentIds,
    memberStudentIds,
    submissions,
    excludedNonMemberSubmissions,
  };
}
