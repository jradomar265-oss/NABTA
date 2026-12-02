"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";

const uuid = z.string().uuid();

function back(schoolId: string, notice: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/teacher/school");
  revalidatePath("/teacher/school/teachers");
  revalidatePath("/teacher/school/classes");
  revalidatePath("/teacher/school/assignments");
  redirect(`/teacher/school/teachers?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(notice)}`);
}

async function teacherClient() {
  const { supabase, user } = await requireActionRole("teacher");
  return { supabase, user };
}

const addTeacherSchema = z.object({
  schoolId: uuid,
  userId: uuid,
  schoolRole: z.enum(["teacher", "admin", "owner"]),
}).strict();

export async function addSchoolTeacher(formData: FormData) {
  const parsed = addTeacherSchema.safeParse({
    schoolId: formData.get("schoolId"),
    userId: formData.get("userId"),
    schoolRole: formData.get("schoolRole"),
  });
  if (!parsed.success) return back(String(formData.get("schoolId") ?? ""), "Enter a valid existing teacher account and school role.", "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("create_school_membership", {
    p_school_id: parsed.data.schoolId,
    p_user_id: parsed.data.userId,
    p_school_role: parsed.data.schoolRole,
  });
  if (error) return back(parsed.data.schoolId, "That teacher membership could not be created.", "error");
  return back(parsed.data.schoolId, "Teacher membership created.");
}

const changeTeacherSchema = z.object({
  schoolId: uuid,
  membershipId: uuid,
  status: z.enum(["active", "suspended", "ended"]),
  role: z.enum(["owner", "admin", "teacher", "student"]).optional(),
  reason: z.enum(["left", "suspended", "transferred", "removed", "account_closed"]).optional(),
}).strict();

export async function changeSchoolTeacher(formData: FormData) {
  const parsed = changeTeacherSchema.safeParse({
    schoolId: formData.get("schoolId"),
    membershipId: formData.get("membershipId"),
    status: formData.get("status"),
    role: formData.get("role") || undefined,
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) return back(String(formData.get("schoolId") ?? ""), "That membership change is invalid.", "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("change_school_membership", {
    p_membership_id: parsed.data.membershipId,
    p_new_status: parsed.data.status,
    p_new_role: parsed.data.role ?? null,
    p_ended_reason: parsed.data.status === "ended" ? (parsed.data.reason ?? "removed") : null,
  });
  if (error) return back(parsed.data.schoolId, error.message.includes("last active Owner") ? "The last active Owner cannot be removed." : "That membership change was denied.", "error");
  return back(parsed.data.schoolId, "Membership updated.");
}

const classSchema = z.object({
  schoolId: uuid,
  name: z.string().trim().min(1).max(80),
  teacherId: uuid,
  gradeLevel: z.coerce.number().int().min(1).max(12).optional(),
  subject: z.string().trim().max(80).optional(),
  description: z.string().trim().max(1000).optional(),
}).strict();

export async function createSchoolClass(formData: FormData) {
  const parsed = classSchema.safeParse({
    schoolId: formData.get("schoolId"),
    name: formData.get("name"),
    teacherId: formData.get("teacherId"),
    gradeLevel: formData.get("gradeLevel") || undefined,
    subject: formData.get("subject") || undefined,
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return back(String(formData.get("schoolId") ?? ""), "Check the class name and responsible teacher.", "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.from("classrooms").insert({
    school_id: parsed.data.schoolId,
    teacher_id: parsed.data.teacherId,
    name: parsed.data.name,
    grade_level: parsed.data.gradeLevel ?? null,
    subject: parsed.data.subject ?? null,
    description: parsed.data.description ?? null,
  });
  if (error) return back(parsed.data.schoolId, "The school class could not be created. The teacher must be an active school member.", "error");
  revalidatePath("/teacher/school/classes");
  redirect(`/teacher/school/classes?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent("School class created.")}`);
}

const updateClassSchema = classSchema.extend({ classroomId: uuid }).strict();

export async function updateSchoolClass(formData: FormData) {
  const parsed = updateClassSchema.safeParse({
    schoolId: formData.get("schoolId"),
    classroomId: formData.get("classroomId"),
    name: formData.get("name"),
    teacherId: formData.get("teacherId"),
    gradeLevel: formData.get("gradeLevel") || undefined,
    subject: formData.get("subject") || undefined,
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return back(String(formData.get("schoolId") ?? ""), "Check the class details.", "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.from("classrooms").update({
    name: parsed.data.name,
    teacher_id: parsed.data.teacherId,
    grade_level: parsed.data.gradeLevel ?? null,
    subject: parsed.data.subject ?? null,
    description: parsed.data.description ?? null,
  }).eq("id", parsed.data.classroomId).eq("school_id", parsed.data.schoolId);
  if (error) return back(parsed.data.schoolId, "That class update was denied.", "error");
  redirect(`/teacher/school/classes?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent("Class updated.")}`);
}

export async function archiveSchoolClass(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  const classroomId = String(formData.get("classroomId") ?? "");
  if (!uuid.safeParse(schoolId).success || !uuid.safeParse(classroomId).success) return back(schoolId, "Invalid class archive request.", "error");
  const { supabase, user } = await teacherClient();
  const { error } = await supabase.from("classrooms").update({
    archived_at: new Date().toISOString(),
    archived_by: user.id,
  }).eq("id", classroomId).eq("school_id", schoolId);
  if (error) return back(schoolId, "That class archive was denied.", "error");
  redirect(`/teacher/school/classes?school=${encodeURIComponent(schoolId)}&notice=${encodeURIComponent("Class archived. Historical records remain.")}`);
}

const assignmentSchema = z.object({
  schoolId: uuid,
  classroomId: uuid,
  lessonId: uuid,
  instructions: z.string().trim().max(2000).optional(),
  availableFrom: z.string().trim().optional(),
  dueAt: z.string().trim().optional(),
}).strict();

export async function createSchoolAssignment(formData: FormData) {
  const parsed = assignmentSchema.safeParse({
    schoolId: formData.get("schoolId"),
    classroomId: formData.get("classroomId"),
    lessonId: formData.get("lessonId"),
    instructions: formData.get("instructions") || undefined,
    availableFrom: formData.get("availableFrom") || undefined,
    dueAt: formData.get("dueAt") || undefined,
  });
  if (!parsed.success) return back(String(formData.get("schoolId") ?? ""), "Choose an authorized class and lesson.", "error");

  const { supabase } = await teacherClient();
  const { data: classroom } = await supabase.from("classrooms").select("id, school_id, archived_at").eq("id", parsed.data.classroomId).maybeSingle();
  if (!classroom || classroom.school_id !== parsed.data.schoolId || classroom.archived_at) return back(parsed.data.schoolId, "That classroom is not available for this school.", "error");

  const { error } = await supabase.from("lesson_assignments").insert({
    lesson_id: parsed.data.lessonId,
    classroom_id: parsed.data.classroomId,
    instructions: parsed.data.instructions ?? null,
    available_from: parsed.data.availableFrom ? new Date(parsed.data.availableFrom).toISOString() : null,
    due_at: parsed.data.dueAt ? new Date(parsed.data.dueAt).toISOString() : null,
  });
  if (error) return back(parsed.data.schoolId, "The assignment could not be created. You must own the lesson and manage the classroom.", "error");
  redirect(`/teacher/school/assignments?school=${encodeURIComponent(parsed.data.schoolId)}&notice=${encodeURIComponent("Assignment created.")}`);
}

export async function archiveSchoolAssignment(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assignmentId = String(formData.get("assignmentId") ?? "");
  if (!uuid.safeParse(schoolId).success || !uuid.safeParse(assignmentId).success) return back(schoolId, "Invalid assignment archive request.", "error");
  const { supabase, user } = await teacherClient();
  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("id, classroom_id, classrooms(school_id)")
    .eq("id", assignmentId)
    .maybeSingle();
  const assignmentClassroom = assignment?.classrooms as { school_id?: string } | null | undefined;
  if (!assignment || assignmentClassroom?.school_id !== schoolId) return back(schoolId, "That assignment is not available for this school.", "error");
  const { error } = await supabase.from("lesson_assignments").update({
    archived_at: new Date().toISOString(),
    archived_by: user.id,
  }).eq("id", assignmentId);
  if (error) return back(schoolId, "That assignment archive was denied.", "error");
  redirect(`/teacher/school/assignments?school=${encodeURIComponent(schoolId)}&notice=${encodeURIComponent("Assignment archived.")}`);
}


