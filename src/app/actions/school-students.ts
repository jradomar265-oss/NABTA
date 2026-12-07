"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { schoolActions } from "@/i18n/messages/school-actions";
import { getI18n } from "@/i18n/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { schoolError } from "@/lib/schools/errors";

function back(schoolId: string, notice: string, kind: "notice" | "error" = "notice"): never {
  redirect(`/school/students?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(notice)}`);
}

const enrollSchema = z.object({
  schoolId: z.string().uuid(),
  classroomId: z.string().uuid(),
  studentId: z.string().uuid(),
}).strict();

export async function enrollSchoolStudent(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.students;
  const parsed = enrollSchema.safeParse({
    schoolId: formData.get("schoolId"),
    classroomId: formData.get("classroomId"),
    studentId: formData.get("studentId"),
  });
  if (!parsed.success) back(String(formData.get("schoolId") ?? ""), t.invalidEnrollment, "error");

  const { supabase } = await requireActionRole("school");
  const { error } = await supabase.rpc("enroll_school_student", {
    p_school_id: parsed.data.schoolId,
    p_classroom_id: parsed.data.classroomId,
    p_student_id: parsed.data.studentId,
  });
  if (error) back(parsed.data.schoolId, schoolError(error, error.message.includes("membership") ? t.noMembership : t.enrollmentDenied, locale), "error");
  redirect(`/school/students?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent(t.enrolled)}`);
}

const addStudentSchema = z.object({
  schoolId: z.string().uuid(),
  userId: z.string().uuid(),
}).strict();

export async function addSchoolStudent(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.students;
  const parsed = addStudentSchema.safeParse({
    schoolId: formData.get("schoolId"),
    userId: formData.get("userId"),
  });
  if (!parsed.success) back(String(formData.get("schoolId") ?? ""), t.invalidStudent, "error");

  const { supabase } = await requireActionRole("school");
  const { error } = await supabase.rpc("create_school_membership", {
    p_school_id: parsed.data.schoolId,
    p_user_id: parsed.data.userId,
    p_school_role: "student",
  });
  if (error) back(parsed.data.schoolId, schoolError(error, t.studentNotCreated, locale), "error");
  redirect(`/school/students?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent(t.studentCreated)}`);
}

export async function endSchoolEnrollment(formData: FormData) {
  const t = (await getI18n(schoolActions)).m.students;
  const schoolId = String(formData.get("schoolId") ?? "");
  const enrollmentId = String(formData.get("enrollmentId") ?? "");
  if (!z.string().uuid().safeParse(schoolId).success || !z.string().uuid().safeParse(enrollmentId).success) {
    back(schoolId, t.invalidEnrollmentRequest, "error");
  }

  const { supabase } = await requireActionRole("school");
  const { error } = await supabase.rpc("end_school_enrollment", { p_enrollment_id: enrollmentId });
  if (error) back(schoolId, t.notEnded, "error");
  redirect(`/school/students?school=${encodeURIComponent(schoolId)}&notice=${encodeURIComponent(t.ended)}`);
}
