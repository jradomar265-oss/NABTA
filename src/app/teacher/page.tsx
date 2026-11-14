import Link from "next/link";

import { assignLesson, createClassroom, createLesson } from "@/app/actions/learning";
import { Icon } from "@/components/ui/icon";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveChallengeGenerator, resolveLessonAnalyzer } from "@/lib/ai";
import { LessonObjectivesPanel, type LastRun, type LessonObjective } from "@/features/teacher-studio/components/LessonObjectivesPanel";
import { AssessmentPanel, type AssessmentView, type QuestionView } from "@/features/teacher-studio/components/AssessmentPanel";

type SearchParams = Promise<{ error?: string; notice?: string; detail?: string }>;
type Classroom = { id: string; name: string; join_code: string; classroom_memberships: { count: number }[] };
type Lesson = { id: string; title: string; learning_objective: string; content: string };

const NOTICES: Record<string, string> = {
  "class-created": "Class created.",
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
};

export default async function TeacherHomePage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const { data: classrooms } = user && supabase ? await supabase.from("classrooms").select("id, name, join_code, classroom_memberships(count)").eq("teacher_id", user.id).order("created_at", { ascending: false }) : { data: [] };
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
    ? await supabase.from("questions").select("id, assessment_id, position, kind, prompt, options, objective_id").order("position", { ascending: true })
    : { data: [] };
  // Teacher-only read: students have no policy on answer_keys.
  const { data: keyRows } = user && supabase
    ? await supabase.from("answer_keys").select("question_id, correct_index, explanation")
    : { data: [] };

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

  const lastRunByLesson = new Map<string, LastRun>();
  for (const row of (runRows ?? []) as (LastRun & { lesson_id: string | null })[]) {
    if (!row.lesson_id || lastRunByLesson.has(row.lesson_id)) continue;
    lastRunByLesson.set(row.lesson_id, row);
  }

  const { setup } = resolveLessonAnalyzer();
  const { setup: challengeSetup } = resolveChallengeGenerator();
  const notice = params.notice ? NOTICES[params.notice] : undefined;

  // Metrics are derived from data already loaded above — no extra queries.
  const classCount = (classrooms ?? []).length;
  // Sum of per-classroom member counts: this counts student PLACES, not unique students.
  const studentPlaces = ((classrooms ?? []) as Classroom[]).reduce(
    (sum, room) => sum + (room.classroom_memberships?.[0]?.count ?? 0),
    0,
  );
  const lessonsAwaitingReview = ((lessons ?? []) as { id: string }[]).filter((lesson) => {
    const list = objectivesByLesson.get(lesson.id) ?? [];
    return list.filter((objective) => objective.approved).length === 0;
  }).length;
  const challengesAwaitingAction = ((assessmentRows ?? []) as { status: string }[]).filter(
    (row) => row.status === "draft" || row.status === "approved",
  ).length;

  return <section className="max-w-[1180px]">
    <p className="t-micro text-plant-600">Teacher studio</p>
    <h1 className="mt-3 text-balance text-[34px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[42px]">
      Plan learning with clarity.
    </h1>
    <p className="mt-3 max-w-2xl text-[13.5px] leading-6 text-ink-muted">
      Create classes, save lesson material, let NABTA propose learning objectives, then approve what students will actually see. Assessments are a later stage.
    </p>
    {params.error && <p className="mt-6 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}{params.detail && <span className="mt-1 block text-xs opacity-80">{params.detail}</span>}</p>}
    {notice && <p className="mt-6 rounded-lg bg-leaf-50 px-4 py-3 text-sm font-semibold text-leaf-700" role="status">{notice}</p>}

    <dl className="mt-8 grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Classes</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{classCount}</dd>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Students joined</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{studentPlaces}</dd>
        <p className="mt-1 text-[10px] text-ink-muted">student places across your classes</p>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Lessons awaiting review</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{lessonsAwaitingReview}</dd>
        <p className="mt-1 text-[10px] text-ink-muted">no approved objectives yet</p>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Challenges awaiting action</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{challengesAwaitingAction}</dd>
        <p className="mt-1 text-[10px] text-ink-muted">draft or approved, not published</p>
      </div>
    </dl>

    {lessonsAwaitingReview > 0 || challengesAwaitingAction > 0 ? (
      <section aria-labelledby="attention-title" className="mt-4 rounded-2xl border border-lime-400/60 bg-lime-50 p-5">
        <h2 className="t-micro text-forest-800" id="attention-title">Needs attention</h2>
        <ul className="mt-2 space-y-1 text-[13px] font-semibold text-forest-900">
          {lessonsAwaitingReview > 0 ? <li>{lessonsAwaitingReview} lesson{lessonsAwaitingReview === 1 ? "" : "s"} waiting for approved objectives</li> : null}
          {challengesAwaitingAction > 0 ? <li>{challengesAwaitingAction} challenge set{challengesAwaitingAction === 1 ? "" : "s"} not published yet</li> : null}
        </ul>
      </section>
    ) : null}

    <div className="mt-8 grid gap-6 lg:grid-cols-[1.45fr_1fr]">
      <div className="scroll-mt-6" id="library">
        <h2 className="t-section">Lesson library</h2>
        {lessons && lessons.length > 0
          ? <div className="mt-4 space-y-4">
            {(lessons as Lesson[]).map((lesson) => {
              const objectives = objectivesByLesson.get(lesson.id) ?? [];
              const approved = objectives.filter((objective) => objective.approved).length;
              return <article className="rounded-xl border border-line bg-white p-5" key={lesson.id}>
                <h3 className="font-bold">{lesson.title}</h3>
                {lesson.learning_objective && <p className="mt-1 text-sm text-ink-soft">Teacher note: {lesson.learning_objective}</p>}
                <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-ink-muted">{lesson.content}</p>

                {classrooms && classrooms.length > 0 && (
                  <form action={assignLesson} className="mt-4 flex flex-wrap items-center gap-3">
                    <input name="lessonId" type="hidden" value={lesson.id} />
                    <label className="sr-only" htmlFor={`class-${lesson.id}`}>Assign to class</label>
                    <select className="min-h-11 rounded-lg border border-line-strong bg-white px-3 text-sm" defaultValue="" id={`class-${lesson.id}`} name="classroomId" required>
                      <option disabled value="">Select a class</option>
                      {(classrooms as Classroom[]).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                    </select>
                    <button className="min-h-11 rounded-lg border border-plant-600 px-4 text-sm font-bold text-plant-700 hover:bg-mint-50" type="submit">Assign to class</button>
                  </form>
                )}

                <details className="mt-4 rounded-xl border border-line bg-white">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-forest-800">
                    Learning objectives <span className="font-normal text-ink-muted">({objectives.length === 0 ? "none yet" : `${approved}/${objectives.length} approved`})</span>
                  </summary>
                  <div className="px-3 pb-3">
                    <LessonObjectivesPanel lessonId={lesson.id} lastRun={lastRunByLesson.get(lesson.id) ?? null} objectives={objectives} setup={setup} />
                  </div>
                </details>

                <details className="mt-3 rounded-xl border border-line bg-white">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-forest-800">
                    Challenges <span className="font-normal text-ink-muted">
                      {(() => {
                        const assessment = assessmentByLesson.get(lesson.id);
                        return assessment ? `${assessment.questions.length} questions · ${assessment.status}` : "not generated";
                      })()}
                    </span>
                  </summary>
                  <div className="px-3 pb-3">
                    <AssessmentPanel
                      approvedObjectiveCount={approved}
                      assessment={assessmentByLesson.get(lesson.id) ?? null}
                      lessonId={lesson.id}
                      objectiveStatements={objectiveStatements}
                      setup={challengeSetup}
                    />
                  </div>
                </details>
              </article>;
            })}
          </div>
          : <p className="mt-4 rounded-xl border border-dashed border-line-strong p-5 text-sm text-ink-muted">Save a lesson, then let NABTA propose learning objectives for you to review.</p>}
      </div>

          <div className="scroll-mt-6" id="classes">
        <h2 className="t-section">Classes</h2>
        {classrooms && classrooms.length > 0
          ? <div className="mt-4 space-y-3">{(classrooms as Classroom[]).map((classroom) => <article className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition hover:border-lime-400/70" key={classroom.id}><h3 className="font-bold">{classroom.name}</h3><p className="mt-2 text-sm text-ink-muted">Join code: <code className="rounded bg-mint-50 px-2 py-1 font-bold text-forest-800">{classroom.join_code}</code></p><p className="mt-3 text-sm text-ink-muted">{classroom.classroom_memberships?.[0]?.count ?? 0} students joined</p><Link className="press mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-lime-50 px-3 text-sm font-bold text-forest-800 hover:bg-lime-100" href={`/teacher/classrooms/${classroom.id}`}>Class analytics<Icon name="arrow-right" size={16} /></Link></article>)}</div>
          : <p className="mt-4 rounded-xl border border-dashed border-line-strong p-5 text-sm text-ink-muted">Create your first class to generate a student join code.</p>}
      </div>

    </div>
    <details className="mt-10 rounded-2xl border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-5 py-4 text-sm font-bold text-ink">
        <span className="inline-flex items-center gap-2"><Icon name="layers" size={20} />Create a class or a lesson</span>
        <Icon className="shrink-0 text-ink-muted" name="chevron" size={16} />
      </summary>
      <div className="px-5 pb-5">
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <form action={createClassroom} className="rounded-2xl border border-line bg-white p-6">
          <h2 className="text-xl font-bold">Create a class</h2>
          <p className="mt-2 text-sm leading-6 text-ink-muted">Students join with the generated code. The grade and subject let NABTA pitch explanations and difficulty at the right level — they are optional, and a class without them still works.</p>
          <label className="mt-5 block text-sm font-semibold">Class name
            <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={80} name="name" placeholder="Grade 8 Science — Ecosystems" required />
          </label>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">Grade <span className="font-normal text-ink-muted">(optional)</span>
              <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" max={12} min={1} name="gradeLevel" placeholder="6" type="number" />
            </label>
            <label className="block text-sm font-semibold">Subject <span className="font-normal text-ink-muted">(optional)</span>
              <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={60} name="subject" placeholder="Mathematics" />
            </label>
          </div>
          <label className="mt-4 block text-sm font-semibold">Curriculum <span className="font-normal text-ink-muted">(optional)</span>
            <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={80} name="curriculum" placeholder="UAE MOE" />
          </label>
          <button className="mt-5 min-h-11 rounded-lg bg-lime-500 px-5 text-sm font-bold text-forest-900 hover:bg-lime-600" type="submit">Create class</button>
        </form>
        <form action={createLesson} className="rounded-2xl border border-line bg-white p-6">
          <h2 className="text-xl font-bold">Create a lesson</h2>
          <label className="mt-4 block text-sm font-semibold">Lesson title
            <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={160} name="title" required />
          </label>
          <label className="mt-4 block text-sm font-semibold">Learning objective <span className="font-normal text-ink-muted">(optional note for the analyser)</span>
            <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={500} name="learningObjective" />
          </label>
          <label className="mt-4 block text-sm font-semibold">Lesson content
            <textarea className="mt-2 min-h-32 w-full rounded-lg border border-line-strong px-3 py-2 font-normal" maxLength={20000} name="content" placeholder="Paste the lesson material here…" required />
          </label>
          <button className="mt-5 min-h-11 rounded-lg bg-lime-500 px-5 text-sm font-bold text-forest-900 hover:bg-lime-600" type="submit">Save lesson</button>
        </form>
      </div>
      </div>
    </details>
  </section>;
}
