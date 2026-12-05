import Link from "next/link";

import { assignLesson, createClassroom, createLesson } from "@/app/actions/learning";
import { Icon } from "@/components/ui/icon";
import { SchoolInvitations } from "@/features/schools/school-invitations";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveChallengeGenerator, resolveLessonAnalyzer } from "@/lib/ai";
import { LessonObjectivesPanel, type LastRun, type LessonObjective } from "@/features/teacher-studio/components/LessonObjectivesPanel";
import { AssessmentPanel, type AssessmentView, type QuestionView } from "@/features/teacher-studio/components/AssessmentPanel";
import { LessonContextPanel, type LessonContextRow } from "@/features/teacher-studio/components/LessonContextPanel";
import { LessonMaterialsPanel, type LessonMaterialRow } from "@/features/teacher-studio/components/LessonMaterialsPanel";
import { OrchestrationPanel } from "@/features/teacher-studio/components/OrchestrationPanel";
import { ClassSnapshot } from "@/features/teacher-analytics/components/class-snapshot";
import { loadTeacherSnapshot } from "@/lib/teacher/snapshot";
import { taughtClasses } from "@/lib/teacher/taught-classes";
import { TeacherFlags } from "@/features/student-plan/teacher-flags";
import { loadTeacherFlags } from "@/lib/learning/plans";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";

type SearchParams = Promise<{ error?: string; notice?: string; detail?: string }>;
type Classroom = { id: string; name: string; join_code: string; teacher_id: string; classroom_memberships: { count: number }[] };
type Lesson = { id: string; title: string; learning_objective: string; content: string };
type LessonContextDbRow = {
  id: string;
  lesson_id: string;
  version: number;
  status: LessonContextRow["status"];
  generation_status: string;
  schema_version: string | null;
  prompt_version: string | null;
  provider: string | null;
  model: string | null;
  source_hash: string | null;
  context: LessonContextRow["context"];
  created_at: string;
  approved_at: string | null;
};

const NOTICES: Record<string, string> = {
  "class-created": "Class created.",
  "school-joined": "You joined the school. Open the school workspace to see your classes.",
  "invitation-declined": "Invitation declined.",
  "lesson-saved": "Lesson saved as a teacher draft.",
  "lesson-assigned": "Lesson assigned to the selected class.",
  "objective-generated": "One objective was generated. Review it before students see it.",
  "objectives-generated": "Objectives were generated. Review and approve them before students see them.",
  "objective-saved": "Objective saved.",
  "objective-removed": "Objective removed.",
  "objective-added": "Your objective was added as a draft.",
  "objectives-approved": "All objectives for this lesson are approved.",
  "challenges-generated": "Challenges generated as a draft. Review every question and its answer key, then approve.",
  "question-saved": "Question saved. The challenge set is back in draft, so students cannot see it until you approve and publish again.",
  "question-removed": "Question removed. The challenge set is back in draft.",
  "assessment-approved": "Challenge set approved. Publish it when you are ready for students to see it.",
  "assessment-published": "Challenge set published to the classes this lesson is assigned to.",
  "assessment-unpublished": "Challenge set unpublished. Students can no longer see it.",
  "context-generated-mock": "Private lesson context generated as a draft. Review it, then approve.",
  "context-generated": "Private lesson context generated as a draft. Review it, then approve.",
  "context-approved": "Private lesson context approved. The previous approved version is kept in history.",
  "orchestration-completed": "Workflow step completed as a draft. Review it above; approval, publishing and assignment remain manual.",
  "flag-resolved": "Marked as mastered. If the student has another objective waiting, it has started.",
  "orchestration-awaiting": "Workflow step produced a draft that needs your approval before the next step can run.",
};

type Step = { label: string; panel?: "objectives" | "challenge"; done?: boolean };

/** What this lesson needs from the teacher next. */
function nextStep(objectives: LessonObjective[], assessment: AssessmentView | undefined, assigned: number): Step {
  if (objectives.length === 0) return { label: "Create objectives", panel: "objectives" };
  if (!objectives.some((objective) => objective.approved)) return { label: "Approve objectives", panel: "objectives" };
  if (!assessment) return { label: "Create a challenge", panel: "challenge" };
  if (assessment.status === "draft") return { label: "Review the challenge", panel: "challenge" };
  if (assessment.status === "approved") return { label: "Publish the challenge", panel: "challenge" };
  if (assigned === 0) return { label: "Assign to a class" };
  return { label: "With students", done: true };
}

const CHALLENGE_STATUS: Record<string, string> = { draft: "Challenge in draft", approved: "Challenge approved", published: "Challenge published" };
const FIELD = "mt-2 min-h-12 w-full rounded-lg border border-line-strong bg-surface px-4 text-base font-normal";

function Panel({ title, note, current, children }: { title: string; note: string; current?: boolean; children: React.ReactNode }) {
  // Closed by default so the overview stays short; the panel holding the next step is marked instead of opened.
  return (
    <details className="group/panel border-t border-line">
      <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
        <span className={`flex items-center gap-2 font-medium ${current ? "text-plant-700" : "text-ink"}`}>
          <Icon className="shrink-0 text-ink-muted transition-transform motion-reduce:transition-none group-open/panel:rotate-90 rtl:group-open/panel:-rotate-90" name="chevron" size={16} />
          {title}
          {current ? <span aria-hidden className="size-2 rounded-full bg-gold-500" /> : null}
        </span>
        <span className="text-ink-muted">{note}</span>
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

export default async function TeacherHomePage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const taught = user && supabase ? await taughtClasses(supabase, user.id) : "";
  const { data: classroomRows } = user && supabase ? await supabase.from("classrooms").select("id, name, join_code, teacher_id, classroom_memberships(count)").or(taught).order("created_at", { ascending: false }) : { data: [] };
  // Read on its own: before the school migrations are applied these columns are missing, and every class keeps its code.
  const { data: schoolClasses } = user && supabase ? await supabase.from("classrooms").select("id, archived_at").or(taught).not("school_id", "is", null) : { data: [] };
  const schoolClassIds = new Set((schoolClasses ?? []).map((row) => row.id as string));
  const archivedIds = new Set((schoolClasses ?? []).filter((row) => row.archived_at).map((row) => row.id as string));
  const classrooms = ((classroomRows ?? []) as Classroom[]).filter((row) => !archivedIds.has(row.id));
  const { data: lessons } = user && supabase ? await supabase.from("lessons").select("id, title, learning_objective, content").eq("teacher_id", user.id).order("created_at", { ascending: false }) : { data: [] };
  const { data: objectiveRows } = user && supabase
    ? await supabase
      .from("lesson_objectives")
      .select("id, lesson_id, position, statement, skills, evidence, source, approved")
      .eq("teacher_id", user.id)
      .order("position", { ascending: true })
    : { data: [] };
  const { data: runRows } = user && supabase
    ? await supabase
      .from("agent_runs")
      .select("lesson_id, status, provider, model, duration_ms, objective_count, repaired, error_message, created_at")
      .eq("teacher_id", user.id)
      .eq("kind", "lesson_analysis")
      .order("created_at", { ascending: false })
      .limit(40)
    : { data: [] };
  const { data: assessmentRows } = user && supabase
    ? await supabase.from("assessments").select("id, lesson_id, title, status").eq("teacher_id", user.id)
    : { data: [] };
  const { data: questionRows } = user && supabase
    ? await supabase.from("questions").select("id, assessment_id, position, kind, prompt, options, objective_id, difficulty").order("position", { ascending: true })
    : { data: [] };
  // Teacher-only read: students have no policy on answer_keys.
  const { data: keyRows } = user && supabase
    ? await supabase.from("answer_keys").select("question_id, correct_index, explanation, option_misconceptions")
    : { data: [] };
  const { data: contextRows } = user && supabase
    ? await supabase
      .from("lesson_contexts")
      .select("id, lesson_id, version, status, generation_status, schema_version, prompt_version, provider, model, source_hash, context, created_at, approved_at")
      .eq("teacher_id", user.id)
      .order("lesson_id", { ascending: true })
      .order("version", { ascending: false })
    : { data: [] };
  const lessonIds = ((lessons ?? []) as Lesson[]).map((lesson) => lesson.id);
  const { data: materialRows } = user && supabase && lessonIds.length > 0
    ? await supabase
      .from("lesson_materials")
      .select("id, lesson_id, original_filename, mime_type, size_bytes, extraction_status, extraction_error, updated_at")
      .in("lesson_id", lessonIds)
    : { data: [] };
  const { data: assignmentRows } = user && supabase && lessonIds.length > 0
    ? await supabase.from("lesson_assignments").select("lesson_id, classroom_id").in("lesson_id", lessonIds)
    : { data: [] };
  const { data: analysisRows } = user && supabase
    ? await supabase.from("learning_analyses").select("lesson_id, classroom_id").eq("teacher_id", user.id)
    : { data: [] };
  const { data: interventionRows } = user && supabase
    ? await supabase.from("interventions").select("lesson_id, classroom_id, objective_id, status").eq("teacher_id", user.id)
    : { data: [] };

  const contextByLesson = new Map<string, LessonContextRow[]>();
  for (const row of (contextRows ?? []) as LessonContextDbRow[]) {
    const list = contextByLesson.get(row.lesson_id) ?? [];
    list.push({
      id: row.id,
      lessonId: row.lesson_id,
      version: row.version,
      status: row.status,
      generationStatus: row.generation_status,
      promptVersion: row.prompt_version ?? null,
      schemaVersion: row.schema_version ?? null,
      provider: row.provider ?? null,
      model: row.model ?? null,
      sourceHash: row.source_hash ?? null,
      createdAt: row.created_at,
      approvedAt: row.approved_at ?? null,
      context: row.context ?? null,
    });
    contextByLesson.set(row.lesson_id, list);
  }

  const materialByLesson = new Map<string, LessonMaterialRow>();
  for (const row of (materialRows ?? []) as Array<LessonMaterialRow & { lesson_id: string }>) {
    materialByLesson.set(row.lesson_id, {
      id: row.id,
      original_filename: row.original_filename,
      mime_type: row.mime_type,
      size_bytes: row.size_bytes,
      extraction_status: row.extraction_status,
      extraction_error: row.extraction_error,
      updated_at: row.updated_at,
    });
  }

  // Server-only provider label for the panel badge. Only non-secret provider and
  // model names are exposed; keys and prompts never reach the client.
  const contextProviderHint = (() => {
    const provider = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();
    if (provider === "openai") {
      const model = (process.env.AI_MODEL ?? process.env.OPENAI_MODEL ?? "").trim();
      return model ? `OpenAI · ${model}` : "OpenAI";
    }
    if (provider === "mock") return "AI-assisted";
    return "Not configured";
  })();

  const objectivesByLesson = new Map<string, LessonObjective[]>();
  const objectiveStatements = new Map<string, string>();
  for (const row of (objectiveRows ?? []) as (LessonObjective & { lesson_id: string })[]) {
    const list = objectivesByLesson.get(row.lesson_id) ?? [];
    list.push({ id: row.id, position: row.position, statement: row.statement, skills: row.skills ?? [], evidence: row.evidence ?? "", source: row.source, approved: row.approved });
    objectivesByLesson.set(row.lesson_id, list);
    objectiveStatements.set(row.id, row.statement.length > 70 ? `${row.statement.slice(0, 67)}...` : row.statement);
  }

  const keyByQuestion = new Map((keyRows ?? []).map((row) => [row.question_id as string, row]));
  const questionsByAssessment = new Map<string, QuestionView[]>();
  for (const row of (questionRows ?? []) as (QuestionView & { assessment_id: string; objective_id: string | null })[]) {
    const key = keyByQuestion.get(row.id);
    const list = questionsByAssessment.get(row.assessment_id) ?? [];
    list.push({
      id: row.id,
      position: row.position,
      kind: row.kind,
      prompt: row.prompt,
      options: row.options ?? [],
      correctIndex: key?.correct_index ?? 0,
      explanation: key?.explanation ?? "",
      objectiveId: row.objective_id,
      difficulty: row.difficulty ?? null,
      misconceptions: (key?.option_misconceptions as string[] | null | undefined) ?? null,
    });
    questionsByAssessment.set(row.assessment_id, list);
  }

  const assessmentByLesson = new Map<string, AssessmentView>();
  for (const row of (assessmentRows ?? []) as { id: string; lesson_id: string; title: string; status: AssessmentView["status"] }[]) {
    assessmentByLesson.set(row.lesson_id, {
      id: row.id,
      title: row.title,
      status: row.status,
      questions: questionsByAssessment.get(row.id) ?? [],
    });
  }

  const classroomsById = new Map(classrooms.map((classroom) => [classroom.id, classroom]));
  const assignedClassroomsByLesson = new Map<string, { id: string; name: string }[]>();
  for (const row of (assignmentRows ?? []) as { lesson_id: string; classroom_id: string }[]) {
    const classroom = classroomsById.get(row.classroom_id);
    if (!classroom) continue;
    const list = assignedClassroomsByLesson.get(row.lesson_id) ?? [];
    list.push({ id: classroom.id, name: classroom.name });
    assignedClassroomsByLesson.set(row.lesson_id, list);
  }
  const analysisClassroomsByLesson = new Map<string, string[]>();
  for (const row of (analysisRows ?? []) as { lesson_id: string; classroom_id: string }[]) {
    const list = analysisClassroomsByLesson.get(row.lesson_id) ?? [];
    list.push(row.classroom_id);
    analysisClassroomsByLesson.set(row.lesson_id, list);
  }
  const interventionsByLesson = new Map<string, { classroomId: string; objectiveId: string; status: string }[]>();
  for (const row of (interventionRows ?? []) as { lesson_id: string; classroom_id: string; objective_id: string; status: string }[]) {
    const list = interventionsByLesson.get(row.lesson_id) ?? [];
    list.push({ classroomId: row.classroom_id, objectiveId: row.objective_id, status: row.status });
    interventionsByLesson.set(row.lesson_id, list);
  }

  const lastRunByLesson = new Map<string, LastRun>();
  for (const row of (runRows ?? []) as (LastRun & { lesson_id: string | null })[]) {
    if (!row.lesson_id || lastRunByLesson.has(row.lesson_id)) continue;
    lastRunByLesson.set(row.lesson_id, row);
  }

  const { setup } = resolveLessonAnalyzer();
  const { setup: challengeSetup } = resolveChallengeGenerator();
  const notice = params.notice ? NOTICES[params.notice] : undefined;

  const rooms = classrooms;
  const library = ((lessons ?? []) as Lesson[]).map((lesson) => {
    const objectives = objectivesByLesson.get(lesson.id) ?? [];
    const assessment = assessmentByLesson.get(lesson.id);
    const assigned = assignedClassroomsByLesson.get(lesson.id) ?? [];
    return { lesson, objectives, assessment, assigned, step: nextStep(objectives, assessment, assigned.length) };
  });
  const waiting = library.filter((entry) => !entry.step.done);

  const snapshot = supabase
    ? await loadTeacherSnapshot(supabase, {
      classrooms: rooms,
      assignments: ((assignmentRows ?? []) as { lesson_id: string; classroom_id: string }[]).map((row) => ({ lessonId: row.lesson_id, classroomId: row.classroom_id })),
      objectives: ((objectiveRows ?? []) as (LessonObjective & { lesson_id: string })[])
        .filter((row) => row.approved)
        .map((row) => ({ id: row.id, lessonId: row.lesson_id, statement: row.statement })),
      lessons: (lessons ?? []) as Lesson[],
      objectiveByQuestion: new Map(((questionRows ?? []) as { id: string; objective_id: string | null }[]).flatMap((row) => row.objective_id ? [[row.id, row.objective_id] as const] : [])),
    })
    : { students: [], objectives: [] };
  const needSupport = snapshot.students.filter((student) => student.state === "needs-support").length;
  const flagResult = supabase ? await loadTeacherFlags(supabase) : { ok: false as const };
  const flags = flagResult.ok ? flagResult.flags : [];
  const flagNames = flags.length && supabase ? await loadClassroomStudentNames(supabase, [...new Set(flags.map((flag) => flag.classroomId))]) : null;
  const nameOf = (studentId: string) => (flagNames?.ok ? flagNames.byStudentId.get(studentId) : undefined) ?? "Student";
  const helpNeeded = new Set(flags.map((flag) => flag.studentId)).size;
  const headline = helpNeeded > 0
    ? `${helpNeeded} student${helpNeeded === 1 ? " needs" : "s need"} your help`
    : needSupport > 0
    ? `${needSupport} student${needSupport === 1 ? " needs" : "s need"} support`
    : waiting.length > 0
      ? `${waiting.length} lesson${waiting.length === 1 ? " is" : "s are"} waiting for you`
      : rooms.length > 0 ? "Everything is up to date" : "Start with your first class";

  return <section>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="s-title">{headline}</h1>
        <p className="mt-1 text-base text-ink-muted">
          {snapshot.students.length} student{snapshot.students.length === 1 ? "" : "s"} in {rooms.length} class{rooms.length === 1 ? "" : "es"}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a className="press inline-flex min-h-12 items-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" href="#create-class">New class</a>
        <a className="press inline-flex min-h-12 items-center rounded-lg bg-plant-600 px-5 text-sm font-medium text-white hover:bg-plant-700" href="#create">New lesson</a>
      </div>
    </div>
    {params.error && <p className="mt-5 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}{params.detail && <span className="mt-1 block text-xs opacity-80">{params.detail}</span>}</p>}
    {notice && <p className="mt-5 rounded-lg bg-lime-100 px-4 py-3 text-sm font-medium text-forest-700" role="status">{notice}</p>}
    {supabase ? <SchoolInvitations supabase={supabase} /> : null}
    <TeacherFlags flags={flags} nameOf={nameOf} />

    {rooms.length > 0 ? <ClassSnapshot objectives={snapshot.objectives} students={snapshot.students} /> : null}

    <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-labelledby="library-title" className="min-w-0 scroll-mt-20 rounded-xl border border-line bg-surface p-5 sm:p-6" id="library">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink" id="library-title">Lessons</h2>
          <span className="text-sm text-ink-muted">{waiting.length > 0 ? `${waiting.length} waiting for you` : `${library.length} in total`}</span>
        </div>
        {library.length > 0 ? <div className="mt-3 divide-y divide-line">
          {library.map(({ lesson, objectives, assessment, assigned, step }) => {
            const approved = objectives.filter((objective) => objective.approved).length;
            const contexts = contextByLesson.get(lesson.id) ?? [];
            return <details className="group/lesson" key={lesson.id} open={lesson.id === waiting[0]?.lesson.id}>
              <summary className="flex min-h-20 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 py-4 [&::-webkit-details-marker]:hidden">
                <Icon className="shrink-0 text-ink-muted transition-transform motion-reduce:transition-none group-open/lesson:rotate-90 rtl:group-open/lesson:-rotate-90" name="chevron" size={20} />
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-base font-semibold text-ink">{lesson.title}</span>
                  <span className="block text-sm text-ink-muted">
                    {approved} of {objectives.length} objective{objectives.length === 1 ? "" : "s"} approved, {(assessment ? CHALLENGE_STATUS[assessment.status] ?? assessment.status : "no challenge yet").toLowerCase()}
                  </span>
                </span>
                <span className={`ms-9 rounded-full px-4 py-2 text-sm font-medium sm:ms-0 ${step.done ? "bg-lime-100 text-forest-700" : "bg-gold-300 text-charcoal"}`}>{step.label}</span>
              </summary>
              <div className="pb-5 sm:ps-9">
                {lesson.learning_objective && <p className="text-sm text-ink-soft">Note: {lesson.learning_objective}</p>}
                <p className="line-clamp-2 whitespace-pre-wrap text-sm leading-6 text-ink-muted">{lesson.content}</p>
                {rooms.length > 0 && (
                  <form action={assignLesson} className="my-4 flex flex-wrap items-center gap-2">
                    <input name="lessonId" type="hidden" value={lesson.id} />
                    <label className="sr-only" htmlFor={`class-${lesson.id}`}>Assign to class</label>
                    <select className="min-h-12 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-sm sm:max-w-64" defaultValue="" id={`class-${lesson.id}`} name="classroomId" required>
                      <option disabled value="">Assign to…</option>
                      {rooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                    </select>
                    <button className="press min-h-12 rounded-lg border border-plant-600 px-5 text-sm font-medium text-plant-700 hover:bg-mint-50" type="submit">Assign</button>
                    {assigned.length > 0 ? <span className="w-full text-sm text-ink-muted">Now with {assigned.map((classroom) => classroom.name).join(", ")}</span> : null}
                  </form>
                )}
                <Panel note={objectives.length === 0 ? "None yet" : `${approved} of ${objectives.length} approved`} current={step.panel === "objectives"} title="Learning objectives">
                  <LessonObjectivesPanel lessonId={lesson.id} lastRun={lastRunByLesson.get(lesson.id) ?? null} objectives={objectives} setup={setup} />
                </Panel>
                <Panel note={assessment ? `${assessment.questions.length} questions` : "Not created"} current={step.panel === "challenge"} title="Challenge">
                  <AssessmentPanel approvedObjectiveCount={approved} assessment={assessment ?? null} lessonId={lesson.id} objectiveStatements={objectiveStatements} setup={challengeSetup} />
                </Panel>
                <Panel note={materialByLesson.get(lesson.id) ? "Uploaded" : "None"} title="Supporting material">
                  <LessonMaterialsPanel lessonId={lesson.id} material={materialByLesson.get(lesson.id) ?? null} />
                </Panel>
                <Panel note={contexts.length === 0 ? "Not created" : `${contexts[0].status}, version ${contexts[0].version}`} title="Private lesson context">
                  <LessonContextPanel contexts={contexts} lessonId={lesson.id} returnTo="/teacher" providerHint={contextProviderHint} />
                </Panel>
                <Panel note="One step at a time" title="Guided workflow">
                  <OrchestrationPanel
                    analysisClassroomIds={analysisClassroomsByLesson.get(lesson.id) ?? []}
                    approvedObjectives={objectives.filter((objective) => objective.approved).map((objective) => ({ id: objective.id, statement: objective.statement }))}
                    assessmentStatus={assessment?.status ?? null}
                    classrooms={assigned.filter((classroom) => classroomsById.get(classroom.id)?.teacher_id === user?.id)}
                    contextStatus={(contexts.find((context) => context.status === "draft" || context.status === "approved")?.status ?? null) as "draft" | "approved" | null}
                    interventions={interventionsByLesson.get(lesson.id) ?? []}
                    lessonId={lesson.id}
                    teacherId={user?.id ?? "teacher"}
                  />
                </Panel>
              </div>
            </details>;
          })}
        </div> : (
          <ol className="mt-4 space-y-2 text-sm leading-6 text-ink-soft">
            <li>1. Save a lesson below.</li>
            <li>2. Approve its objectives.</li>
            <li>3. Create a challenge, approve it and publish it.</li>
            <li>4. Assign the lesson to a class, then read the results here.</li>
          </ol>
        )}
      </section>

      <section aria-labelledby="classes-title" className="scroll-mt-20 rounded-xl border border-line bg-surface p-5 sm:p-6" id="classes">
        <h2 className="text-lg font-semibold text-ink" id="classes-title">My classrooms</h2>
        {rooms.length > 0 ? (
          <ul className="mt-2 divide-y divide-line">
            {rooms.map((classroom) => (
              <li key={classroom.id}>
                <Link className="flex min-h-18 items-center gap-3 py-3" href={`/teacher/classrooms/${classroom.id}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium text-ink">{classroom.name}</span>
                    <span className="block text-sm text-ink-muted">{classroom.classroom_memberships?.[0]?.count ?? 0} joined{schoolClassIds.has(classroom.id) ? (classroom.teacher_id === user?.id ? ", school class" : ", shared with you") : <>, code <code className="font-sans font-semibold text-ink">{classroom.join_code}</code></>}</span>
                  </span>
                  <Icon className="shrink-0 text-ink-muted" name="arrow-right" size={20} />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm leading-6 text-ink-muted">Create your first class to get a code students can join with.</p>}
      </section>
    </div>

    <section aria-label="Create" className="mt-4 grid scroll-mt-20 items-start gap-4 lg:grid-cols-2" id="create">
      <form action={createLesson} className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">New lesson</h2>
        <label className="mt-4 block text-sm font-medium">Lesson title
          <input className={FIELD} maxLength={160} name="title" required />
        </label>
        <label className="mt-4 block text-sm font-medium">Learning objective <span className="font-normal text-ink-muted">(optional)</span>
          <input className={FIELD} maxLength={500} name="learningObjective" />
        </label>
        <label className="mt-4 block text-sm font-medium">Lesson text
          <textarea className={`${FIELD} min-h-40 py-3`} maxLength={20000} minLength={40} name="content" placeholder="Write or paste what students will learn from." required />
          <span className="mt-1 block text-xs font-normal leading-5 text-ink-muted">At least 40 characters. Explanations and questions are based on this text.</span>
        </label>
        <button className="press mt-5 min-h-12 rounded-lg bg-plant-600 px-6 text-sm font-medium text-white hover:bg-plant-700" type="submit">Save lesson</button>
      </form>
      <form action={createClassroom} className="scroll-mt-20 rounded-xl border border-line bg-surface p-5 sm:p-6" id="create-class">
        <h2 className="text-lg font-semibold text-ink">New class</h2>
        <label className="mt-4 block text-sm font-medium">Class name
          <input className={FIELD} maxLength={80} name="name" placeholder="Grade 8 Science" required />
        </label>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">Grade <span className="font-normal text-ink-muted">(optional)</span>
            <input className={FIELD} max={12} min={1} name="gradeLevel" placeholder="6" type="number" />
          </label>
          <label className="block text-sm font-medium">Subject <span className="font-normal text-ink-muted">(optional)</span>
            <input className={FIELD} maxLength={60} name="subject" placeholder="Mathematics" />
          </label>
        </div>
        <label className="mt-4 block text-sm font-medium">Curriculum <span className="font-normal text-ink-muted">(optional)</span>
          <input className={FIELD} maxLength={80} name="curriculum" placeholder="UAE MOE" />
        </label>
        <p className="mt-2 text-xs leading-5 text-ink-muted">Grade and subject set the level of explanations.</p>
        <button className="press mt-5 min-h-12 rounded-lg bg-plant-600 px-6 text-sm font-medium text-white hover:bg-plant-700" type="submit">Create class</button>
      </form>
    </section>
  </section>;
}
