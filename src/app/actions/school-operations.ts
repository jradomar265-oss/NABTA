import { LocalDateTimeInput } from "@/components/ui/local-datetime-input";
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { schoolActions } from "@/i18n/messages/school-actions";
import { getI18n } from "@/i18n/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { schoolError } from "@/lib/schools/errors";

const uuid = z.string().uuid();

type Page = "teachers" | "classes" | "assignments";

/** Returns to the page the form is on, with its message. */
function back(page: Page, schoolId: string, notice: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/school", "layout");
  redirect(`/school/${page}?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(notice)}`);
}
async function teacherClient() {
  const { supabase, user } = await requireActionRole("school");
  return { supabase, user };
}

const addTeacherSchema = z.object({
  schoolId: uuid,
  userId: uuid,
  schoolRole: z.enum(["teacher", "admin", "owner"]),
}).strict();

export async function addSchoolTeacher(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const parsed = addTeacherSchema.safeParse({
    schoolId: formData.get("schoolId"),
    userId: formData.get("userId"),
    schoolRole: formData.get("schoolRole"),
  });
  if (!parsed.success) return back("teachers", String(formData.get("schoolId") ?? ""), t.invalidTeacher, "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("create_school_membership", {
    p_school_id: parsed.data.schoolId,
    p_user_id: parsed.data.userId,
    p_school_role: parsed.data.schoolRole,
  });
  if (error) return back("teachers", parsed.data.schoolId, schoolError(error, t.teacherNotCreated, locale), "error");
  return back("teachers", parsed.data.schoolId, t.teacherCreated);
}

const changeTeacherSchema = z.object({
  schoolId: uuid,
  membershipId: uuid,
  status: z.enum(["active", "suspended", "ended"]),
  role: z.enum(["owner", "admin", "teacher", "student"]).optional(),
  reason: z.enum(["left", "suspended", "transferred", "removed", "account_closed"]).optional(),
}).strict();

export async function changeSchoolTeacher(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const parsed = changeTeacherSchema.safeParse({
    schoolId: formData.get("schoolId"),
    membershipId: formData.get("membershipId"),
    status: formData.get("status"),
    role: formData.get("role") || undefined,
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) return back("teachers", String(formData.get("schoolId") ?? ""), t.membershipInvalid, "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("change_school_membership", {
    p_membership_id: parsed.data.membershipId,
    p_new_status: parsed.data.status,
    p_new_role: parsed.data.role ?? null,
    p_ended_reason: parsed.data.status === "ended" ? (parsed.data.reason ?? "removed") : null,
  });
  if (error) return back("teachers", parsed.data.schoolId, schoolError(error, t.membershipDenied, locale), "error");
  return back("teachers", parsed.data.schoolId, t.membershipUpdated);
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
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const parsed = classSchema.safeParse({
    schoolId: formData.get("schoolId"),
    name: formData.get("name"),
    teacherId: formData.get("teacherId"),
    gradeLevel: formData.get("gradeLevel") || undefined,
    subject: formData.get("subject") || undefined,
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return back("classes", String(formData.get("schoolId") ?? ""), t.checkClass, "error");

  const { supabase } = await teacherClient();
  const { error } = await supabase.from("classrooms").insert({
    school_id: parsed.data.schoolId,
    teacher_id: parsed.data.teacherId,
    name: parsed.data.name,
    grade_level: parsed.data.gradeLevel ?? null,
    subject: parsed.data.subject ?? null,
    description: parsed.data.description ?? null,
  });
  if (error) return back("classes", parsed.data.schoolId, schoolError(error, t.classNotCreated, locale), "error");
  return back("classes", parsed.data.schoolId, t.classCreated);
}

const updateClassSchema = classSchema.extend({ classroomId: uuid }).strict();

export async function updateSchoolClass(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const parsed = updateClassSchema.safeParse({
    schoolId: formData.get("schoolId"),
    classroomId: formData.get("classroomId"),
    name: formData.get("name"),
    teacherId: formData.get("teacherId"),
    gradeLevel: formData.get("gradeLevel") || undefined,
    subject: formData.get("subject") || undefined,
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return back("classes", String(formData.get("schoolId") ?? ""), t.checkClassDetails, "error");

  const { supabase } = await teacherClient();
  const { data: changed, error } = await supabase.from("classrooms").update({
    name: parsed.data.name,
    teacher_id: parsed.data.teacherId,
    grade_level: parsed.data.gradeLevel ?? null,
    subject: parsed.data.subject ?? null,
    description: parsed.data.description ?? null,
  }).eq("id", parsed.data.classroomId).eq("school_id", parsed.data.schoolId).select("id");
  if (error) return back("classes", parsed.data.schoolId, schoolError(error, t.classUpdateDenied, locale), "error");
  if (!changed?.length) return back("classes", parsed.data.schoolId, t.classUpdateDenied, "error");
  return back("classes", parsed.data.schoolId, t.classUpdated);
}

export async function archiveSchoolClass(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const schoolId = String(formData.get("schoolId") ?? "");
  const classroomId = String(formData.get("classroomId") ?? "");
  if (!uuid.safeParse(schoolId).success || !uuid.safeParse(classroomId).success) return back("classes", schoolId, t.invalidArchive, "error");
  const reopen = formData.get("change") === "reopen";
  const { supabase, user } = await teacherClient();
  const { data: changed, error } = await supabase.from("classrooms").update({
    archived_at: reopen ? null : new Date().toISOString(),
    archived_by: reopen ? null : user.id,
  }).eq("id", classroomId).eq("school_id", schoolId).select("id");
  if (error || !changed?.length) return back("classes", schoolId, schoolError(error ?? { message: "" }, t.changeDenied, locale), "error");
  return back("classes", schoolId, reopen ? t.classReopened : t.classArchived);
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
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const parsed = assignmentSchema.safeParse({
    schoolId: formData.get("schoolId"),
    classroomId: formData.get("classroomId"),
    lessonId: formData.get("lessonId"),
    instructions: formData.get("instructions") || undefined,
    availableFrom: formData.get("availableFrom") || undefined,
    dueAt: formData.get("dueAt") || undefined,
  });
  if (!parsed.success) return back("assignments", String(formData.get("schoolId") ?? ""), t.chooseClassLesson, "error");

  const { supabase } = await teacherClient();
  const { data: classroom } = await supabase.from("classrooms").select("id, school_id, archived_at").eq("id", parsed.data.classroomId).maybeSingle();
  if (!classroom || classroom.school_id !== parsed.data.schoolId || classroom.archived_at) return back("assignments", parsed.data.schoolId, t.classroomUnavailable, "error");

  const instant = (value: string | undefined) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  };
  const availableFrom = instant(parsed.data.availableFrom);
  const dueAt = instant(parsed.data.dueAt);
  if (availableFrom === undefined || dueAt === undefined) return back("assignments", parsed.data.schoolId, t.chooseClassLesson, "error");
  const details = {
    instructions: parsed.data.instructions ?? null,
    available_from: availableFrom,
    due_at: dueAt,
  };
  const { error } = await supabase.from("lesson_assignments").insert({
    lesson_id: parsed.data.lessonId,
    classroom_id: parsed.data.classroomId,
    ...details,
  });
  // A lesson has one assignment per class. Assigning it again restores an archived one, with its progress.
  if (error?.code === "23505") {
    // The database stops new assignments for a school past its grace period, but only on insert.
    const { data: restricted } = await supabase.rpc("my_school_restrictions");
    if (((restricted ?? []) as { school_id: string }[]).some((row) => row.school_id === parsed.data.schoolId)) {
      return back("assignments", parsed.data.schoolId, schoolError({ message: "school is over its plan limits" }, t.assignmentNotCreated, locale), "error");
    }
    const { data: restored } = await supabase
      .from("lesson_assignments")
      .update({ ...details, archived_at: null, archived_by: null })
      .eq("lesson_id", parsed.data.lessonId)
      .eq("classroom_id", parsed.data.classroomId)
      .not("archived_at", "is", null)
      .select("id");
    if (!restored?.length) return back("assignments", parsed.data.schoolId, t.alreadyAssigned, "error");
    return back("assignments", parsed.data.schoolId, t.assignmentRestored);
  }
  if (error) return back("assignments", parsed.data.schoolId, schoolError(error, t.assignmentNotCreated, locale), "error");
  return back("assignments", parsed.data.schoolId, t.assignmentCreated);
}

export async function archiveSchoolAssignment(formData: FormData) {
  const { m } = await getI18n(schoolActions);
  const t = m.operations;
  const schoolId = String(formData.get("schoolId") ?? "");
  const assignmentId = String(formData.get("assignmentId") ?? "");
  if (!uuid.safeParse(schoolId).success || !uuid.safeParse(assignmentId).success) return back("assignments", schoolId, t.invalidAssignmentArchive, "error");
  const { supabase, user } = await teacherClient();
  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("id, classroom_id, classrooms(school_id)")
    .eq("id", assignmentId)
    .maybeSingle();
  const assignmentClassroom = assignment?.classrooms as { school_id?: string } | null | undefined;
  if (!assignment || assignmentClassroom?.school_id !== schoolId) return back("assignments", schoolId, t.assignmentUnavailable, "error");
  const { data: changed, error } = await supabase.from("lesson_assignments").update({
    archived_at: new Date().toISOString(),
    archived_by: user.id,
  }).eq("id", assignmentId).select("id");
  if (error || !changed?.length) return back("assignments", schoolId, t.assignmentArchiveDenied, "error");
  return back("assignments", schoolId, t.assignmentArchived);
}

const classTeacherSchema = z.object({ schoolId: uuid, classroomId: uuid, userId: uuid });

/** The class keeps its lead teacher; this adds or removes a colleague who teaches in it. */
export async function changeClassTeacher(formData: FormData) {
  const { m, locale } = await getI18n(schoolActions);
  const t = m.operations;
  const schoolId = String(formData.get("schoolId") ?? "");
  const parsed = classTeacherSchema.safeParse({ schoolId, classroomId: formData.get("classroomId"), userId: formData.get("userId") });
  if (!parsed.success) return back("classes", schoolId, t.chooseTeacher, "error");

  const { supabase } = await teacherClient();
  const remove = formData.get("change") === "remove";
  const { error } = await supabase.rpc(remove ? "remove_class_teacher" : "add_class_teacher", {
    p_classroom_id: parsed.data.classroomId,
    p_user_id: parsed.data.userId,
  });
  if (error) return back("classes", schoolId, schoolError(error, t.changeDenied, locale), "error");
  return back("classes", schoolId, remove ? t.teacherRemoved : t.teacherAdded);
}