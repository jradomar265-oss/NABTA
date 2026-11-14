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

  const hasClasses = classCount > 0;
  const attentionCount = lessonsAwaitingReview + challengesAwaitingAction;

  return <section className="max-w-[1180px]">
    <p className="t-micro text-plant-600">Teacher studio</p>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-balance text-[34px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[42px]">
          Plan learning with clarity.
        </h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-6 text-ink-muted">
          Create classes, save lesson material, approve the objectives students will see, then read the evidence.
        </p>
      </div>
      <a className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-lime-500 px-5 text-sm font-extrabold text-forest-900 hover:bg-lime-600" href="#classes">
        <Icon name="layers" size={16} />Go to my classes
      </a>
    </div>
    {params.error && <p className="mt-5 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}{params.detail && <span className="mt-1 block text-xs opacity-80">{params.detail}</span>}</p>}
    {notice && <p className="mt-5 rounded-lg bg-leaf-50 px-4 py-3 text-sm font-semibold text-leaf-700" role="status">{notice}</p>}

    <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[
        { label: "Classes", value: classCount, note: "you teach" },
        { label: "Students", value: studentPlaces, note: "places joined" },
        { label: "Awaiting review", value: lessonsAwaitingReview, note: "no approved objectives" },
        { label: "Challenges", value: challengesAwaitingAction, note: "draft or approved" },
      ].map((metric) => (
        <div className="rounded-xl border border-line bg-white px-4 py-3" key={metric.label}>
          <dt className="t-micro">{metric.label}</dt>
          <dd className="mt-1 text-[24px] font-extrabold leading-none tabular-nums text-forest-800">{metric.value}</dd>
          <p className="mt-1 text-[10px] text-ink-muted">{metric.note}</p>
        </div>
      ))}
    </dl>

    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.55fr_1fr]">
      <div className="space-y-6">
        <section aria-labelledby="classes-title" className="scroll-mt-6" id="classes">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="t-section" id="classes-title">My classrooms</h2>
            <a className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-[12.5px] font-bold text-plant-700 hover:underline" href="#create">Create</a>
          </div>
          {hasClasses ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(classrooms as Classroom[]).map((classroom) => (
                <article className="rounded-2xl border border-line bg-white p-4 shadow-soft transition hover:border-lime-400/70" key={classroom.id}>
                  <h3 className="truncate text-[15px] font-extrabold tracking-[-0.01em] text-forest-800">{classroom.name}</h3>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-ink-muted">
                    <code className="rounded-md bg-mint-50 px-2 py-0.5 font-bold tracking-[0.08em] text-forest-800">{classroom.join_code}</code>
                    <span>{classroom.classroom_memberships?.[0]?.count ?? 0} joined</span>
                  </div>
                  <Link className="press mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-lime-50 px-3 text-[12.5px] font-extrabold text-forest-800 hover:bg-lime-100" href={`/teacher/classrooms/${classroom.id}`}>
                    Open analytics <Icon name="arrow-right" size={16} />
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-dashed border-line-strong p-5 text-sm text-ink-muted">Create your first class to generate a student join code.</p>
          )}
        </section>

        <section aria-labelledby="library-title" className="scroll-mt-6" id="library">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="t-section" id="library-title">Lesson library</h2>
            <span className="text-[11.5px] font-bold text-ink-muted">{((lessons ?? []) as Lesson[]).length} lessons</span>
          </div>
          {(lessons ?? []).length > 0 ? <div className="mt-3 space-y-3">
            {(lessons as Lesson[]).map((lesson) => {
              const objectives = objectivesByLesson.get(lesson.id) ?? [];
              const approved = objectives.filter((objective) => objective.approved).length;
              return <article className="rounded-xl border border-line bg-white p-4" key={lesson.id}>
                <h3 className="text-[15px] font-extrabold text-forest-800">{lesson.title}</h3>
                {lesson.learning_objective && <p className="mt-1 text-[12.5px] text-ink-soft">Note: {lesson.learning_objective}</p>}
                <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-[12.5px] leading-6 text-ink-muted">{lesson.content}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className={approved > 0 ? "rounded-md bg-lime-50 px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-forest-800" : "rounded-md bg-mint-50 px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-ink-muted"}>{approved}/{objectives.length} approved</span>
                  {assessmentByLesson.get(lesson.id) ? <span className="rounded-md bg-mint-50 px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-ink-muted">{assessmentByLesson.get(lesson.id)!.status}</span> : null}
                </div>
                {classrooms && classrooms.length > 0 && (
                  <form action={assignLesson} className="mt-3 flex flex-wrap items-center gap-2">
                    <input name="lessonId" type="hidden" value={lesson.id} />
                    <label className="sr-only" htmlFor={`class-${lesson.id}`}>Assign to class</label>
                    <select className="min-h-11 rounded-lg border border-line-strong bg-white px-2 text-[12.5px]" defaultValue="" id={`class-${lesson.id}`} name="classroomId" required>
                      <option disabled value="">Assign to…</option>
                      {(classrooms as Classroom[]).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                    </select>
                    <button className="min-h-11 rounded-full border border-plant-600 px-3 text-[12.5px] font-bold text-plant-700 hover:bg-mint-50" type="submit">Assign</button>
                  </form>
                )}
                <details className="mt-3 rounded-lg border border-line">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center px-3 text-[12.5px] font-bold text-forest-800">Learning objectives <span className="font-normal text-ink-muted">({objectives.length === 0 ? "none yet" : "review"})</span></summary>
                  <div className="px-2 pb-2"><LessonObjectivesPanel lessonId={lesson.id} lastRun={lastRunByLesson.get(lesson.id) ?? null} objectives={objectives} setup={setup} /></div>
                </details>
                <details className="mt-2 rounded-lg border border-line">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center px-3 text-[12.5px] font-bold text-forest-800">Challenges <span className="font-normal text-ink-muted">{(() => { const assessment = assessmentByLesson.get(lesson.id); return assessment ? `${assessment.questions.length} questions` : "not generated"; })()}</span></summary>
                  <div className="px-2 pb-2"><AssessmentPanel approvedObjectiveCount={approved} assessment={assessmentByLesson.get(lesson.id) ?? null} lessonId={lesson.id} objectiveStatements={objectiveStatements} setup={challengeSetup} /></div>
                </details>
              </article>;
            })}
          </div> : <p className="mt-3 rounded-xl border border-dashed border-line-strong p-5 text-sm text-ink-muted">Save a lesson, then let NABTA propose learning objectives for you to review.</p>}
        </section>
      </div>

      <aside className="space-y-4">
        <section aria-labelledby="attention-title" className="rounded-2xl border border-lime-400/60 bg-lime-50 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="t-micro text-forest-800" id="attention-title">Needs attention</h2>
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-forest-800">{attentionCount}</span>
          </div>
          {attentionCount > 0 ? (
            <ul className="mt-2 space-y-1.5 text-[12.5px] font-semibold text-forest-900">
              {lessonsAwaitingReview > 0 ? <li>{lessonsAwaitingReview} lesson{lessonsAwaitingReview === 1 ? "" : "s"} still need approved objectives</li> : null}
              {challengesAwaitingAction > 0 ? <li>{challengesAwaitingAction} challenge set{challengesAwaitingAction === 1 ? "" : "s"} not published yet</li> : null}
            </ul>
          ) : <p className="mt-2 text-[12.5px] leading-6 text-forest-900/80">Nothing pending. Every lesson has approved objectives and every challenge is published.</p>}
        </section>

        <section aria-labelledby="actions-title" className="rounded-2xl border border-line bg-white p-4">
          <h2 className="t-micro" id="actions-title">Quick actions</h2>
          <div className="mt-2 space-y-2">
            <a className="press flex min-h-11 items-center justify-between gap-2 rounded-xl bg-mint-50 px-3 text-[12.5px] font-bold text-forest-800 hover:bg-mint-100" href="#create"><span>Create a class or lesson</span><Icon name="arrow-right" size={16} /></a>
            <a className="press flex min-h-11 items-center justify-between gap-2 rounded-xl bg-mint-50 px-3 text-[12.5px] font-bold text-forest-800 hover:bg-mint-100" href="/teacher/analytics"><span>Class analytics</span><Icon name="arrow-right" size={16} /></a>
          </div>
        </section>

        <section aria-labelledby="flow-title" className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="t-micro" id="flow-title">The flow</h2>
          <ol className="mt-2 space-y-1.5 text-[12px] font-semibold text-ink-soft">
            <li>1. Save a lesson</li>
            <li>2. Approve its objectives</li>
            <li>3. Generate, approve and publish a challenge</li>
            <li>4. Assign the lesson to a class</li>
            <li>5. Read the evidence in the classroom page</li>
          </ol>
        </section>
      </aside>
    </div>

    <details className="mt-8 scroll-mt-6 rounded-2xl border border-line bg-surface" id="create">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-5 py-4 text-sm font-bold text-ink">
        <span className="inline-flex items-center gap-2"><Icon name="layers" size={20} />Create a class or a lesson</span>
        <Icon className="shrink-0 text-ink-muted" name="chevron" size={16} />
      </summary>
      <div className="px-5 pb-5">
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <form action={createClassroom} className="rounded-2xl border border-line bg-white p-5">
            <h2 className="text-lg font-extrabold">Create a class</h2>
            <p className="mt-2 text-[12.5px] leading-6 text-ink-muted">Students join with the generated code. Grade and subject are optional and only tune the level of explanations.</p>
            <label className="mt-4 block text-sm font-semibold">Class name
              <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={80} name="name" placeholder="Grade 8 Science — Ecosystems" required />
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Grade <span className="font-normal text-ink-muted">(optional)</span>
                <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" max={12} min={1} name="gradeLevel" placeholder="6" type="number" />
              </label>
              <label className="block text-sm font-semibold">Subject <span className="font-normal text-ink-muted">(optional)</span>
                <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={60} name="subject" placeholder="Mathematics" />
              </label>
            </div>
            <label className="mt-3 block text-sm font-semibold">Curriculum <span className="font-normal text-ink-muted">(optional)</span>
              <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={80} name="curriculum" placeholder="UAE MOE" />
            </label>
            <button className="mt-4 min-h-11 rounded-lg bg-lime-500 px-5 text-sm font-bold text-forest-900 hover:bg-lime-600" type="submit">Create class</button>
          </form>
          <form action={createLesson} className="rounded-2xl border border-line bg-white p-5">
            <h2 className="text-lg font-extrabold">Create a lesson</h2>
            <label className="mt-4 block text-sm font-semibold">Lesson title
              <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={160} name="title" required />
            </label>
            <label className="mt-3 block text-sm font-semibold">Learning objective <span className="font-normal text-ink-muted">(optional note for the analyser)</span>
              <input className="mt-2 min-h-11 w-full rounded-lg border border-line-strong px-3 font-normal" maxLength={500} name="learningObjective" />
            </label>
            <label className="mt-3 block text-sm font-semibold">Lesson content
              <textarea className="mt-2 min-h-32 w-full rounded-lg border border-line-strong px-3 py-2 font-normal" maxLength={20000} name="content" placeholder="Paste the lesson material here…" required />
            </label>
            <button className="mt-4 min-h-11 rounded-lg bg-lime-500 px-5 text-sm font-bold text-forest-900 hover:bg-lime-600" type="submit">Save lesson</button>
          </form>
        </div>
      </div>
    </details>
  </section>;
}
