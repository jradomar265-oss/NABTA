import { readAllIn } from "@/lib/supabase/read-all";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  RPC,
  type ClassStudentRow,
  type ClassTop10Row,
  type CompetitionAwardRow,
  type CompetitionAwardWithSettlement,
  type CompetitionResultRow,
  type CompetitionRow,
  type EligibleAssessment,
  type StudentClassroom,
} from "@/lib/competitions/contract";

/**
 * Server-side read layer for competitions and leaderboards.
 *
 * Everything here runs with the signed-in user's Supabase client, so RLS is the
 * final authority. The explicit checks below give clear UI states instead of
 * silent empty pages; they never widen access.
 */

type Supabase = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

const COMPETITION_COLUMNS =
  "id, classroom_id, assessment_id, created_by, title, opens_at, closes_at, xp_reward, participation_xp, marks_reward, winner_count, status, closed_at, early_closed_at, early_close_reason, active_revision, created_at";

const RESULT_COLUMNS =
  "competition_id, revision, student_id, best_score, best_total, best_pct, best_at, ord, is_winner";

const AWARD_COLUMNS =
  "id, competition_id, results_revision, student_id, kind, amount, is_winner, awarded_at, marks_approved_by, marks_approved_at, voided_at, settlement_eligible";

function firstRow<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
type SettlementState = { settled: boolean; reversed: boolean };

async function loadSettlementStates(
  supabase: Supabase,
  competitionIds: string[],
): Promise<Map<string, SettlementState>> {
  const states = new Map<string, SettlementState>();
  for (const competitionId of competitionIds) {
    const { data } = await supabase.rpc(RPC.settlementState, {
      p_competition_id: competitionId,
    });
    for (const row of (data ?? []) as Array<{ award_id: string; settled: boolean; reversed: boolean }>) {
      states.set(row.award_id, { settled: row.settled, reversed: row.reversed });
    }
  }
  return states;
}

export async function currentUserId(supabase: Supabase): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/**
 * Teacher ownership is checked twice: here for the UI state, and again inside
 * every RPC by the database. A mismatch can therefore never widen access.
 */
async function teacherOwnsClassroom(
  supabase: Supabase,
  classroomId: string,
  userId: string,
): Promise<{ id: string; name: string } | null> {
  const { data } = await supabase
    .from("classrooms")
    .select("id, name, teacher_id")
    .eq("id", classroomId)
    .maybeSingle();
  if (!data || data.teacher_id !== userId) return null;
  return { id: data.id as string, name: data.name as string };
}

export type TeacherCompetitionItem = {
  competition: CompetitionRow;
  results: Array<CompetitionResultRow & { display_name: string }>;
  awards: CompetitionAwardWithSettlement[];
  /** Awards stay locked until the scheduled closing time, by database rule. */
  rewardsUnlocked: boolean;
  canEdit: boolean;
};

export type TeacherCompetitionsView =
  | { status: "unconfigured" }
  | { status: "forbidden" }
  | {
      status: "ok";
      classroom: { id: string; name: string };
      competitions: TeacherCompetitionItem[];
      eligibleAssessments: EligibleAssessment[];
      students: ClassStudentRow[];
    };

export async function loadTeacherCompetitionsView(
  classroomId: string,
): Promise<TeacherCompetitionsView> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "unconfigured" };

  const userId = await currentUserId(supabase);
  if (!userId) return { status: "forbidden" };

  const classroom = await teacherOwnsClassroom(supabase, classroomId, userId);
  if (!classroom) return { status: "forbidden" };

  const [competitionRes, assignmentRes, studentRes] = await Promise.all([
    supabase
      .from("competitions")
      .select(COMPETITION_COLUMNS)
      .eq("classroom_id", classroomId)
      .order("created_at", { ascending: false }),
    supabase
      .from("lesson_assignments")
      .select("lesson_id, lessons(title)")
      .eq("classroom_id", classroomId),
    supabase.rpc(RPC.classStudents, { p_classroom_id: classroomId }),
  ]);

  const competitions = (competitionRes.data ?? []) as CompetitionRow[];
  const competitionIds = competitions.map((row) => row.id);

  // Every closed competition adds a row per participant, so a class passes the 1000-row cap.
  const [resultsRes, awardsRes] = await Promise.all([
    readAllIn<CompetitionResultRow>(competitionIds, (batch, from, to) =>
      supabase.from("competition_results").select(RESULT_COLUMNS).in("competition_id", batch)
        .order("competition_id").order("revision").order("student_id").range(from, to)),
    readAllIn<CompetitionAwardRow>(competitionIds, (batch, from, to) =>
      supabase.from("competition_awards").select(AWARD_COLUMNS).in("competition_id", batch).order("id").range(from, to)),
  ]);

  const allResults = (resultsRes.data ?? []) as CompetitionResultRow[];
  const allAwards = (awardsRes.data ?? []) as CompetitionAwardRow[];
  const settlementStates = await loadSettlementStates(supabase, competitionIds);
  const students = (studentRes.data ?? []) as ClassStudentRow[];
  const nameById = new Map(students.map((row) => [row.student_id, row.display_name]));

  // Eligible assessments: published challenges for lessons assigned to this class,
  // authored by this teacher — exactly what create_competition_draft() accepts.
  const lessonIds = ((assignmentRes.data ?? []) as Array<{ lesson_id: string }>).map(
    (row) => row.lesson_id,
  );
  let eligibleAssessments: EligibleAssessment[] = [];
  if (lessonIds.length > 0) {
    const { data: assessmentRows } = await supabase
      .from("assessments")
      .select("id, title, lesson_id, status, kind, teacher_id, lessons(title)")
      .in("lesson_id", lessonIds)
      .eq("status", "published")
      .eq("kind", "challenge")
      .eq("teacher_id", userId)
      .order("title", { ascending: true });

    eligibleAssessments = ((assessmentRows ?? []) as Array<{
      id: string;
      title: string;
      lesson_id: string;
      lessons: { title: string } | { title: string }[] | null;
    }>).map((row) => ({
      id: row.id,
      title: row.title,
      lesson_id: row.lesson_id,
      lesson_title: firstRow(row.lessons)?.title ?? "Lesson",
    }));
  }

  const now = Date.now();
  const items: TeacherCompetitionItem[] = competitions.map((competition) => {
    const activeRevision = competition.active_revision;
    const results = allResults
      .filter((row) => row.competition_id === competition.id && row.revision === activeRevision)
      .sort((a, b) => a.ord - b.ord)
      .map((row) => ({ ...row, display_name: nameById.get(row.student_id) ?? "Student" }));

    const awards = allAwards
      .filter((row) => row.competition_id === competition.id && row.voided_at === null)
      .map((row) => ({
        ...row,
        ...(settlementStates.get(row.id) ?? { settled: false, reversed: false }),
      }));

    return {
      competition,
      results,
      awards,
      rewardsUnlocked:
        competition.status === "closed" && now >= new Date(competition.closes_at).getTime(),
      canEdit: competition.status === "draft",
    };
  });

  return { status: "ok", classroom, competitions: items, eligibleAssessments, students };
}

export type StudentCompetitionItem = {
  competition: CompetitionRow;
  classroomName: string;
  /** True when the database returned a row for this student in the active revision. */
  participated: boolean;
  result: CompetitionResultRow | null;
  awards: CompetitionAwardWithSettlement[];
};

export type StudentCompetitionsView =
  | { status: "unconfigured" }
  | { status: "ok"; competitions: StudentCompetitionItem[]; classrooms: StudentClassroom[] };

export async function loadStudentCompetitionsView(): Promise<StudentCompetitionsView> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "unconfigured" };

  const userId = await currentUserId(supabase);
  if (!userId) return { status: "ok", competitions: [], classrooms: [] };

  const { data: membershipRows } = await supabase
    .from("classroom_memberships")
    .select("classroom_id, classrooms(name)")
    .eq("student_id", userId);

  const classrooms: StudentClassroom[] = ((membershipRows ?? []) as Array<{
    classroom_id: string;
    classrooms: { name: string } | { name: string }[] | null;
  }>).map((row) => ({
    id: row.classroom_id,
    name: firstRow(row.classrooms)?.name ?? "Class",
  }));

  const classIds = classrooms.map((row) => row.id);
  if (classIds.length === 0) return { status: "ok", competitions: [], classrooms };

  const { data: competitionRows } = await supabase
    .from("competitions")
    .select(COMPETITION_COLUMNS)
    .in("classroom_id", classIds)
    .in("status", ["published", "closed"])
    .order("closes_at", { ascending: true });

  const competitions = (competitionRows ?? []) as CompetitionRow[];
  const competitionIds = competitions.map((row) => row.id);

  const [resultRes, awardRes] = await Promise.all([
    competitionIds.length
      ? supabase
          .from("competition_results")
          .select(RESULT_COLUMNS)
          .in("competition_id", competitionIds)
          .eq("student_id", userId)
      : Promise.resolve({ data: [] as CompetitionResultRow[] }),
    competitionIds.length
      ? supabase.from("competition_awards").select(AWARD_COLUMNS).in("competition_id", competitionIds)
      : Promise.resolve({ data: [] as CompetitionAwardRow[] }),
  ]);

  const myResults = ((resultRes.data ?? []) as CompetitionResultRow[]).filter((row) => {
    const parent = competitions.find((competition) => competition.id === row.competition_id);
    return parent ? row.revision === parent.active_revision : false;
  });
  const resultByCompetition = new Map(myResults.map((row) => [row.competition_id, row]));
  const allAwards = (awardRes.data ?? []) as CompetitionAwardRow[];
  const settlementStates = await loadSettlementStates(supabase, competitionIds);
  const classroomNameById = new Map(classrooms.map((row) => [row.id, row.name]));

  const items: StudentCompetitionItem[] = competitions.map((competition) => {
    const result = resultByCompetition.get(competition.id) ?? null;
    return {
      competition,
      classroomName: classroomNameById.get(competition.classroom_id) ?? "Class",
      participated: result !== null,
      result,
      awards: allAwards
        .filter((row) => row.competition_id === competition.id && row.voided_at === null)
        .map((row) => ({
          ...row,
          ...(settlementStates.get(row.id) ?? { settled: false, reversed: false }),
        })),
    };
  });

  return { status: "ok", competitions: items, classrooms };
}

export type LeaderboardView =
  | { status: "unconfigured" }
  | { status: "ok"; rows: Array<ClassTop10Row & { classroomName: string }>; classrooms: StudentClassroom[] };

export async function loadStudentLeaderboardView(): Promise<LeaderboardView> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "unconfigured" };

  const userId = await currentUserId(supabase);
  if (!userId) return { status: "ok", rows: [], classrooms: [] };

  const { data: membershipRows } = await supabase
    .from("classroom_memberships")
    .select("classroom_id, classrooms(name)")
    .eq("student_id", userId);

  const classrooms: StudentClassroom[] = ((membershipRows ?? []) as Array<{
    classroom_id: string;
    classrooms: { name: string } | { name: string }[] | null;
  }>).map((row) => ({
    id: row.classroom_id,
    name: firstRow(row.classrooms)?.name ?? "Class",
  }));

  const rows: Array<ClassTop10Row & { classroomName: string }> = [];
  for (const classroom of classrooms) {
    // The database returns zero rows for anyone who is neither a member nor the
    // owning teacher, so an unauthorized class id cannot leak a ranking.
    const { data } = await supabase.rpc(RPC.classTop10, { p_classroom_id: classroom.id });
    for (const row of (data ?? []) as ClassTop10Row[]) {
      rows.push({ ...row, classroomName: classroom.name });
    }
  }

  return { status: "ok", rows, classrooms };
}
