import type { requireActionRole } from "@/lib/auth/action-role";

if (typeof window !== "undefined") throw new Error("Classroom student names are server-only.");

type SupabaseActionClient = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

export type ClassroomStudentName = {
  classroomId: string;
  studentId: string;
  displayName: string;
};

export type ClassroomStudentNamesResult =
  | { ok: true; students: ClassroomStudentName[]; byStudentId: Map<string, string> }
  | { ok: false; reason: string };

/**
 * C1 — resolve teacher-visible student names through the existing
 * `class_students(p_classroom_id)` SECURITY DEFINER RPC (migration 017).
 *
 * The RPC enforces classroom ownership, returns only (student_id, display_name),
 * filters to student-role members and never widens `profiles` RLS. This helper
 * never falls back to a direct profiles read; on an authorization/query error it
 * fails closed and callers use their safe generic label.
 */
export async function loadClassroomStudentNames(
  supabase: SupabaseActionClient,
  classroomIds: readonly string[],
): Promise<ClassroomStudentNamesResult> {
  const ids = [...new Set(classroomIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return { ok: true, students: [], byStudentId: new Map() };

  const students: ClassroomStudentName[] = [];
  for (const classroomId of ids) {
    const { data, error } = await supabase.rpc("class_students", { p_classroom_id: classroomId });
    if (error) return { ok: false, reason: "Student names are unavailable for this classroom." }; // i18n-ignore (internal reason, not shown to users)

    const rows = (data ?? []) as { student_id?: unknown; display_name?: unknown }[];
    for (const row of rows) {
      if (typeof row.student_id !== "string" || row.student_id.length === 0) {
        return { ok: false, reason: "The classroom directory returned an invalid student id." }; // i18n-ignore (internal reason, not shown to users)
      }
      const displayName =
        typeof row.display_name === "string" && row.display_name.trim().length > 0
          ? row.display_name.trim()
          : "Student";
      students.push({ classroomId, studentId: row.student_id, displayName });
    }
  }

  students.sort((left, right) => {
    const byName = left.displayName.localeCompare(right.displayName);
    return byName !== 0 ? byName : left.studentId.localeCompare(right.studentId);
  });
  const byStudentId = new Map<string, string>();
  for (const student of students) {
    if (!byStudentId.has(student.studentId)) byStudentId.set(student.studentId, student.displayName);
  }

  return { ok: true, students, byStudentId };
}
