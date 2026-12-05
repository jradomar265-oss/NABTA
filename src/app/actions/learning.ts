"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionRole } from "@/lib/auth/action-role";

function teacherError(message: string): never {
  redirect(`/teacher?error=${encodeURIComponent(message)}`);
}

function studentError(message: string): never {
  redirect(`/student?error=${encodeURIComponent(message)}`);
}

export async function createClassroom(formData: FormData) {
  const parsed = z.object({
    name: z.string().trim().min(1).max(80),
    // Education context is optional: a class without it still works, prompts fall back
    // to neutral wording rather than assuming a year group.
    gradeLevel: z.union([z.literal(""), z.coerce.number().int().min(1).max(12)]).optional(),
    subject: z.string().trim().max(60).optional(),
    curriculum: z.string().trim().max(80).optional(),
  }).safeParse({
    name: formData.get("name"),
    gradeLevel: formData.get("gradeLevel") ?? "",
    subject: formData.get("subject") ?? "",
    curriculum: formData.get("curriculum") ?? "",
  });
  if (!parsed.success) teacherError("Enter a class name of up to 80 characters, and a grade between 1 and 12 if you set one.");
  const { supabase, user } = await requireActionRole("teacher");
  const { error } = await supabase.from("classrooms").insert({
    name: parsed.data.name,
    teacher_id: user.id,
    grade_level: parsed.data.gradeLevel === "" || parsed.data.gradeLevel === undefined ? null : parsed.data.gradeLevel,
    subject: parsed.data.subject || null,
    curriculum: parsed.data.curriculum || null,
  });
  if (error) teacherError("We could not create that class. Please try again.");
  revalidatePath("/teacher");
  redirect("/teacher?notice=class-created");
}

export async function createLesson(formData: FormData) {
  const parsed = z.object({
    title: z.string().trim().min(1).max(160),
    learningObjective: z.string().trim().max(500),
    content: z.string().trim().min(40, "Lesson text must contain at least 40 characters of meaningful content.").max(20000),
  }).safeParse({ title: formData.get("title"), learningObjective: formData.get("learningObjective"), content: formData.get("content") });
  if (!parsed.success) teacherError("Add a title and at least 40 characters of meaningful lesson text. The objective note is optional.");
  const { supabase, user } = await requireActionRole("teacher");
  const { error } = await supabase.from("lessons").insert({
    teacher_id: user.id,
    title: parsed.data.title,
    learning_objective: parsed.data.learningObjective,
    content: parsed.data.content,
  });
  if (error) teacherError("We could not save that lesson. Please try again.");
  revalidatePath("/teacher");
  redirect("/teacher?notice=lesson-saved");
}

export async function assignLesson(formData: FormData) {
  const parsed = z.object({ lessonId: z.string().uuid(), classroomId: z.string().uuid() }).safeParse({ lessonId: formData.get("lessonId"), classroomId: formData.get("classroomId") });
  if (!parsed.success) teacherError("Choose both a class and a lesson.");
  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.from("lesson_assignments").upsert({ lesson_id: parsed.data.lessonId, classroom_id: parsed.data.classroomId }, { onConflict: "lesson_id,classroom_id" });
  if (error) teacherError("We could not assign that lesson. Please try again.");
  // Assigning a lesson whose assignment was archived brings it back.
  await supabase
    .from("lesson_assignments")
    .update({ archived_at: null, archived_by: null })
    .eq("lesson_id", parsed.data.lessonId)
    .eq("classroom_id", parsed.data.classroomId)
    .not("archived_at", "is", null);
  revalidatePath("/teacher");
  revalidatePath("/student");
  redirect("/teacher?notice=lesson-assigned");
}

export async function joinClassroom(formData: FormData) {
  const parsed = z.object({ code: z.string().trim().regex(/^[a-zA-Z0-9]{6}$/) }).safeParse({ code: formData.get("code") });
  if (!parsed.success) studentError("Enter the six-character class code from your teacher.");
  const { supabase } = await requireActionRole("student");
  const { error } = await supabase.rpc("join_classroom_by_code", { p_join_code: parsed.data.code });
  if (error) studentError("That class code could not be joined. Check it with your teacher and try again.");
  revalidatePath("/student");
  redirect("/student?notice=class-joined");
}

export async function saveOnboardingProfile(formData: FormData) {
  const parsed = z.object({
    displayName: z.string().trim().min(1).max(80),
    avatarKey: z.enum(["sprout", "sun", "leaf"]),
  }).safeParse({
    displayName: formData.get("displayName"),
    avatarKey: formData.get("avatarKey"),
  });
  if (!parsed.success) {
    redirect("/onboarding?step=profile&error=" + encodeURIComponent("Choose a name and one of the available growth markers."));
  }

  const { supabase, user } = await requireActionRole("student");
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName, avatar_key: parsed.data.avatarKey })
    .eq("id", user.id);
  if (error) {
    redirect("/onboarding?step=profile&error=" + encodeURIComponent("We could not save your profile. Please try again."));
  }

  revalidatePath("/onboarding");
  redirect("/onboarding?step=class");
}

export async function completeStudentRegistration(formData: FormData) {
  const parsed = z.object({
    displayName: z.string().trim().min(1).max(80),
    avatarKey: z.enum(["sprout", "sun", "leaf"]),
    code: z.string().trim().regex(/^[a-zA-Z0-9]{6}$/),
  }).safeParse({
    displayName: formData.get("displayName"),
    avatarKey: formData.get("avatarKey"),
    code: formData.get("code"),
  });
  if (!parsed.success) {
    redirect("/onboarding?step=class&error=" + encodeURIComponent("Enter your name, choose a marker, and use the six-character class code from your teacher."));
  }

  const { supabase, user } = await requireActionRole("student");
  const { error: joinError } = await supabase.rpc("join_classroom_by_code", { p_join_code: parsed.data.code });
  if (joinError) {
    redirect("/onboarding?step=class&error=" + encodeURIComponent("That class code could not be joined. Check it with your teacher."));
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName,
      avatar_key: parsed.data.avatarKey,
      onboarding_completed: true,
    })
    .eq("id", user.id);
  if (profileError) {
    redirect("/onboarding?step=class&error=" + encodeURIComponent("Your class was joined, but your profile could not be saved. Please try again."));
  }

  revalidatePath("/student");
  redirect("/onboarding/complete");
}

export async function saveStudentOnboarding(formData: FormData) {  const parsed = z.object({
    displayName: z.string().trim().min(1).max(80),
    avatarKey: z.enum(["sprout", "sun", "leaf"]),
  }).safeParse({ displayName: formData.get("displayName"), avatarKey: formData.get("avatarKey") });
  if (!parsed.success) studentError("Choose a name and one of the available character markers.");
  const { supabase, user } = await requireActionRole("student");
  const { error } = await supabase.from("profiles").update({ display_name: parsed.data.displayName, avatar_key: parsed.data.avatarKey, onboarding_completed: true }).eq("id", user.id);
  if (error) studentError("We could not save your learning profile. Please try again.");
  revalidatePath("/student");
  redirect("/student?notice=profile-saved");
}

/**
 * Updates the editable part of a student's profile without re-running onboarding.
 * Only the authenticated student's own row can be changed; ownership is enforced by
 * the session-scoped client and the profiles update policy/column grants.
 */
export async function updateStudentProfile(formData: FormData) {
  const parsed = z.object({
    displayName: z.string().trim().min(1).max(80),
    avatarKey: z.enum(["sprout", "sun", "leaf"]),
  }).safeParse({ displayName: formData.get("displayName"), avatarKey: formData.get("avatarKey") });
  if (!parsed.success) redirect("/student/profile?error=" + encodeURIComponent("Choose a name and one of the available character markers."));

  const { supabase, user } = await requireActionRole("student");
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName, avatar_key: parsed.data.avatarKey })
    .eq("id", user.id);
  if (error) redirect("/student/profile?error=" + encodeURIComponent("We could not update your profile. Please try again."));

  revalidatePath("/student");
  revalidatePath("/student/profile");
  redirect("/student/profile?notice=profile-updated");
}

/**
 * Records that a student has studied an assigned lesson.
 *
 * This is a study acknowledgement, not mastery: the row only opens the next quest.
 * The RPC re-checks the student role and classroom membership server-side, and the
 * table grants are select-only so no client can write progress or XP directly.
 */
export async function markLessonStudied(assignmentId: string) {
  const parsed = z.string().uuid().safeParse(assignmentId);
  if (!parsed.success) studentError("That quest could not be found.");
  const { supabase } = await requireActionRole("student");
  const { error } = await supabase.rpc("mark_lesson_studied", { p_assignment: parsed.data });
  if (error) studentError("We could not save your study progress. Please try again.");
  revalidatePath("/student");
}

/** Form-friendly wrapper so a plain <form action> can mark study from the quest page. */
export async function markLessonStudiedFromForm(formData: FormData) {
  const parsed = z.string().uuid().safeParse(formData.get("assignmentId"));
  if (!parsed.success) studentError("That quest could not be found.");
  await markLessonStudied(parsed.data);
  revalidatePath("/student");
}
