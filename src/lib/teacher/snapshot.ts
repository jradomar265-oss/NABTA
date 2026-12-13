import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import {
  objectivePerformance,
  rangeStart,
  studentInsights,
  type Assignment,
  type Membership,
  type ObjectiveInput,
  type ObjectiveRow,
  type StudentRow,
} from "@/lib/teacher/analytics";
import { readAllIn } from "@/lib/supabase/read-all";

type Client = Parameters<typeof loadClassroomStudentNames>[0];

/**
 * The teacher overview's evidence for the last 30 days. Same rules and same default
 * period as /teacher/analytics, so the two pages never disagree.
 */
export async function loadTeacherSnapshot(
  supabase: Client,
  input: {
    classrooms: { id: string; name: string }[];
    assignments: Assignment[];
    objectives: ObjectiveInput[];
    lessons: { id: string; title: string }[];
    objectiveByQuestion: Map<string, string>;
  },
): Promise<{ students: StudentRow[]; objectives: ObjectiveRow[] }> {
  const classroomIds = input.classrooms.map((classroom) => classroom.id);
  if (classroomIds.length === 0) return { students: [], objectives: [] };

  const [{ data: memberRows }, names] = await Promise.all([
    supabase.from("classroom_memberships").select("classroom_id, student_id").in("classroom_id", classroomIds),
    loadClassroomStudentNames(supabase, classroomIds),
  ]);
  const members: Membership[] = ((memberRows ?? []) as { classroom_id: string; student_id: string }[])
    .map((row) => ({ classroomId: row.classroom_id, studentId: row.student_id }));
  const studentIds = [...new Set(members.map((member) => member.studentId))];

  const since = rangeStart("30", new Date())!.toISOString();
  const { data: submissionRows } = await readAllIn<{ id: string; student_id: string; submitted_at: string }>(studentIds, (batch, from, to) =>
    supabase.from("submissions").select("id, student_id, submitted_at").in("student_id", batch).gte("submitted_at", since).order("id").range(from, to));
  const submissions = new Map(
    ((submissionRows ?? []) as { id: string; student_id: string; submitted_at: string }[]).map((row) => [row.id, row]),
  );
  const { data: answerRows, error: answerError } = await readAllIn<{ submission_id: string; question_id: string; is_correct: boolean }>([...submissions.keys()], (batch, from, to) =>
    supabase.from("student_answers").select("submission_id, question_id, is_correct").in("submission_id", batch).order("id").range(from, to));

  if (answerError) throw new Error("Class answers could not be loaded.");
  const byObjective = new Map<string, { answers: number; correct: number }>();
  const byStudent = new Map<string, { answers: number; correct: number; lastActivity: string | null }>();
  for (const answer of (answerRows ?? []) as { submission_id: string; question_id: string; is_correct: boolean }[]) {
    const submission = submissions.get(answer.submission_id);
    if (!submission) continue;
    const hit = answer.is_correct ? 1 : 0;
    const objectiveId = input.objectiveByQuestion.get(answer.question_id);
    if (objectiveId) {
      const entry = byObjective.get(objectiveId) ?? { answers: 0, correct: 0 };
      byObjective.set(objectiveId, { answers: entry.answers + 1, correct: entry.correct + hit });
    }
    const student = byStudent.get(submission.student_id) ?? { answers: 0, correct: 0, lastActivity: null };
    byStudent.set(submission.student_id, {
      answers: student.answers + 1,
      correct: student.correct + hit,
      lastActivity: !student.lastActivity || submission.submitted_at > student.lastActivity ? submission.submitted_at : student.lastActivity,
    });
  }

  const classroomsById = new Map(input.classrooms.map((classroom) => [classroom.id, classroom.name]));
  const lessonsById = new Map(input.lessons.map((lesson) => [lesson.id, lesson.title]));
  return {
    students: studentInsights({ kind: "all" }, members, classroomsById, names.ok ? names.byStudentId : new Map(), byStudent),
    objectives: objectivePerformance({ kind: "all" }, input.objectives, input.assignments, classroomsById, lessonsById, byObjective),
  };
}
