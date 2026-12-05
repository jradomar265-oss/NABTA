"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import { schoolError } from "@/lib/schools/errors";

function back(schoolId: string, notice: string, kind: "notice" | "error" = "notice"): never {
  redirect(`/teacher/school/students?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(notice)}`);
}

const enrollSchema = z.object({
  schoolId: z.string().uuid(),
  classroomId: z.string().uuid(),
  studentId: z.string().uuid(),
}).strict();

export async function enrollSchoolStudent(formData: FormData) {
  const parsed = enrollSchema.safeParse({
    schoolId: formData.get("schoolId"),
    classroomId: formData.get("classroomId"),
    studentId: formData.get("studentId"),
  });
  if (!parsed.success) back(String(formData.get("schoolId") ?? ""), "Enter a valid student and classroom.", "error");

  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("enroll_school_student", {
    p_school_id: parsed.data.schoolId,
    p_classroom_id: parsed.data.classroomId,
    p_student_id: parsed.data.studentId,
  });
  if (error) back(parsed.data.schoolId, schoolError(error, error.message.includes("membership") ? "The student does not have an active school membership." : "That enrollment was denied."), "error");
  redirect(`/teacher/school/students?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent("Student enrolled.")}`);
}

const addStudentSchema = z.object({
  schoolId: z.string().uuid(),
  userId: z.string().uuid(),
}).strict();

export async function addSchoolStudent(formData: FormData) {
  const parsed = addStudentSchema.safeParse({
    schoolId: formData.get("schoolId"),
    userId: formData.get("userId"),
  });
  if (!parsed.success) back(String(formData.get("schoolId") ?? ""), "Enter a valid existing student account.", "error");

  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("create_school_membership", {
    p_school_id: parsed.data.schoolId,
    p_user_id: parsed.data.userId,
    p_school_role: "student",
  });
  if (error) back(parsed.data.schoolId, schoolError(error, "That student membership could not be created."), "error");
  redirect(`/teacher/school/students?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent("Student membership created.")}`);
}

export async function endSchoolEnrollment(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  const enrollmentId = String(formData.get("enrollmentId") ?? "");
  if (!z.string().uuid().safeParse(schoolId).success || !z.string().uuid().safeParse(enrollmentId).success) {
    back(schoolId, "Invalid enrollment request.", "error");
  }

  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("end_school_enrollment", { p_enrollment_id: enrollmentId });
  if (error) back(schoolId, "That enrollment could not be ended.", "error");
  redirect(`/teacher/school/students?school=${encodeURIComponent(schoolId)}&notice=${encodeURIComponent("Enrollment ended. Historical records remain.")}`);
}
