import Link from "next/link";

import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClassTop10Row, StudentClassroom } from "@/lib/competitions/contract";
import { loadStudentLeaderboardView } from "@/lib/competitions/queries";

export const dynamic = "force-dynamic";

type LeaderboardRow = ClassTop10Row & { classroomName: string };
type ClassSection = StudentClassroom & { rows: LeaderboardRow[] };

/**
 * `loadStudentLeaderboardView()` returns one flat list: for each of the student's
 * classrooms, that class's ranked rows (already top-10, highest class XP first),
 * concatenated in membership-query order. The page needs one section per class, so
 * the rows are grouped back by `classroomName`.
 *
 * `class_top10` returns no classroom id, so the class name is the only grouping key
 * available. Two classrooms that share a display name therefore merge into a single
 * section instead of having their rows duplicated into two identical headings.
 * Sections are sorted deterministically by class name (tie-break: id), because the
 * membership query has no ORDER BY of its own.
 */
function groupRowsByClassroom(
  classrooms: StudentClassroom[],
  rows: LeaderboardRow[],
): ClassSection[] {
  const rowsByClassroom = new Map<string, LeaderboardRow[]>();
  for (const row of rows) {
    const bucket = rowsByClassroom.get(row.classroomName);
    if (bucket) bucket.push(row);
    else rowsByClassroom.set(row.classroomName, [row]);
  }

  const byRank = (left: LeaderboardRow, right: LeaderboardRow) =>
    left.rank - right.rank || right.class_xp - left.class_xp;

  const sections: ClassSection[] = [];
  const seen = new Set<string>();
  // The membership query has no ORDER BY, so its order is unspecified; the
  // deterministic sort below (name, then id) fixes the rendered section order.
  for (const classroom of classrooms) {
    if (seen.has(classroom.name)) continue;
    seen.add(classroom.name);
    const sectionRows = (rowsByClassroom.get(classroom.name) ?? []).slice().sort(byRank);
    sections.push({ id: classroom.id, name: classroom.name, rows: sectionRows });
  }

  // Defensive: if a row ever arrives for a class the membership query did not return,
  // keep it visible rather than silently dropping a student from the page.
  for (const [name, extraRows] of rowsByClassroom) {
    if (seen.has(name)) continue;
    seen.add(name);
    sections.push({ id: `class-${name}`, name, rows: extraRows.slice().sort(byRank) });
  }

  sections.sort(
    (left, right) =>
      left.name.localeCompare(right.name, "en") || left.id.localeCompare(right.id, "en"),
  );

  return sections;
}

/** Distinct top-three treatment: lime/forest for 1st, softer mint/line for 2nd and 3rd. */
const MEDALS: Record<
  number,
  { label: string; rankTone: string; rowTone: string; labelTone: string }
> = {
  1: {
    label: "1st",
    rankTone: "bg-lime-500 text-forest-900",
    rowTone: "border-lime-500/50 bg-lime-50",
    labelTone: "bg-lime-500 text-forest-900",
  },
  2: {
    label: "2nd",
    rankTone: "bg-mint-200 text-forest-800",
    rowTone: "border-mint-200 bg-mint-50",
    labelTone: "bg-mint-200 text-forest-800",
  },
  3: {
    label: "3rd",
    rankTone: "border border-line-strong bg-white text-forest-800",
    rowTone: "border-line bg-white/80",
    labelTone: "border border-line-strong bg-white text-ink-soft",
  },
};

function LeaderboardEntry({ row, isCurrent }: { row: LeaderboardRow; isCurrent: boolean }) {
  const medal = MEDALS[row.rank];
  const rowTone = isCurrent
    ? "border-lime-500/60 bg-lime-soft ring-2 ring-lime-500/40"
    : medal?.rowTone ?? "border-line/70 bg-white/80";
  const rankTone = medal?.rankTone ?? "border border-line bg-white text-ink-soft";

  return (
    <li className={`flex items-center gap-3 rounded-2xl border px-3 py-3 shadow-soft sm:px-4 ${rowTone}`}>
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-full text-[13px] font-extrabold tabular-nums ${rankTone}`}
      >
        <span className="sr-only">Rank </span>
        {row.rank}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 break-words text-[15px] font-bold leading-snug text-ink">
            {row.display_name || "Student"}
          </span>
          {medal ? (
            <span
              aria-hidden="true"
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] ${medal.labelTone}`}
            >
              {medal.label}
            </span>
          ) : null}
          {isCurrent ? (
            <span className="shrink-0 rounded-full bg-lime-500 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-forest-900">
              You
            </span>
          ) : null}
        </span>
      </span>

      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-extrabold tabular-nums text-forest-800">
          {row.class_xp}
        </span>
        <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-ink-soft">
          XP
        </span>
      </span>
    </li>
  );
}

function OwnStandingCard({
  displayName,
  xp,
  level,
}: {
  displayName: string;
  xp: number;
  level: number;
}) {
  const initial = displayName.trim().charAt(0).toUpperCase() || "N";

  return (
    <section aria-label="Your standing" className="nb-card mt-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-14 shrink-0 place-items-center rounded-full bg-lime-soft text-xl font-extrabold text-forest-800 ring-2 ring-white"
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="t-micro">Your standing</p>
          <p className="mt-1 break-words text-lg font-extrabold leading-snug tracking-[-0.02em] text-ink">
            {displayName}
          </p>
          <p className="mt-0.5 text-[12px] font-semibold text-ink-muted">Level {level} learner</p>
        </div>
        <div className="ms-auto text-right">
          <p className="text-2xl font-extrabold leading-none tabular-nums text-forest-800">{xp}</p>
          <p className="t-micro mt-1">Total XP</p>
        </div>
      </div>
      <p className="mt-3 text-[11.5px] leading-5 text-ink-muted">
        Your total XP is stored on your profile. The class lists below rank only XP awarded for
        graded work in that class, so a class total can differ from your total.
      </p>
    </section>
  );
}

export default async function StudentLeaderboardsPage() {
  const profile = await requireRole("student");
  const view = await loadStudentLeaderboardView();

  if (view.status === "unconfigured") {
    return (
      <section>
        <p className="t-micro text-forest-700">Class leaderboards</p>
        <h1 className="s-title mt-1">Leaderboards</h1>
        <div className="nb-card mt-5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-mint text-forest-800"
            >
              <Icon name="award" />
            </span>
            <div>
              <p className="text-[15px] font-extrabold">Leaderboards are not connected yet</p>
              <p className="mt-1 text-[12.5px] leading-6 text-ink-muted">
                Your XP is still recorded. Class rankings will appear here once leaderboards are
                enabled for your school.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // The signed-in student's own name, XP and level are read with the user-scoped
  // client: RLS restricts the row to `profiles.id = auth.uid()`. XP and level are only
  // displayed here; ranks always come from the database's class_top10 result.
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const { data: student } =
    user && supabase
      ? await supabase
          .from("profiles")
          .select("display_name, xp, level")
          .eq("id", user.id)
          .maybeSingle()
      : { data: null };

  const displayName = (student?.display_name as string | undefined) ?? profile.display_name;
  const xp = Math.max(0, (student?.xp as number | undefined) ?? 0);
  const level = Math.max(1, (student?.level as number | undefined) ?? 1);
  // `class_top10` deliberately exposes no student id (rank, display_name, class_xp only),
  // so the signed-in student can only be recognised by display_name equality against
  // their own profile row. A match can therefore belong to a classmate who shares the
  // name; the list says that under every class where a match is highlighted.
  const ownName = displayName.trim();
  const sections = groupRowsByClassroom(view.classrooms, view.rows);
  // class_top10 rows carry only the classroom display name, so same-named classes merge
  // into one section. Surface that on the page instead of letting two classes look like one.
  const hasDuplicateClassNames =
    new Set(view.classrooms.map((classroom) => classroom.name)).size !== view.classrooms.length;

  return (
    <section>
      <p className="t-micro text-forest-700">Class leaderboards</p>
      <h1 className="s-title mt-1">Leaderboards</h1>
      <p className="mt-2 max-w-xl text-[13px] leading-6 text-ink-soft">
        Class XP is earned from graded work in your classes. It reflects effort and consistency, not
        academic mastery.
      </p>

      <OwnStandingCard displayName={displayName} level={level} xp={xp} />

      {view.classrooms.length === 0 ? (
        <div className="nb-card mt-5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky text-forest-800"
            >
              <Icon name="school" />
            </span>
            <div>
              <p className="text-[15px] font-extrabold">No class yet</p>
              <p className="mt-1 text-[12.5px] leading-6 text-ink-muted">
                Leaderboards are per class. Join a class with the code from your teacher and your
                class rankings will appear here.
              </p>
              <Link className="nb-btn nb-btn-lime press mt-3" href="/student">
                Go to Home
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          {hasDuplicateClassNames ? (
            <p className="mt-4 px-1 text-[11px] leading-5 text-ink-soft">
              Two of your classes share the same name, so their rows are shown in a single list.
            </p>
          ) : null}
          {sections.map((section) => {
            const ownMatches = section.rows.filter(
              (row) => row.display_name.trim() === ownName,
            );

            return (
              <section
                aria-label={`${section.name} leaderboard`}
                className="mt-7"
                key={section.id}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h2 className="min-w-0 break-words text-[17px] font-extrabold tracking-[-0.02em] text-ink">
                    {section.name}
                  </h2>
                  <p className="t-meta shrink-0 text-ink-soft">Top 10 by class XP</p>
                </div>

                {section.rows.length === 0 ? (
                  <p className="nb-card mt-3 p-5 text-[12.5px] leading-6 text-ink-muted">
                    No ranking is available for this class right now.
                  </p>
                ) : (
                  <>
                    <ol
                      aria-label={`Top 10 by class XP in ${section.name}`}
                      className="mt-3 space-y-2"
                    >
                      {section.rows.map((row, rowIndex) => (
                        <LeaderboardEntry
                          isCurrent={row.display_name.trim() === ownName}
                          key={`${row.classroomName}-${row.rank}-${row.display_name}-${rowIndex}`}
                          row={row}
                        />
                      ))}
                    </ol>
                    {ownMatches.length === 0 ? (
                      <p className="mt-2 px-1 text-[11px] leading-5 text-ink-soft">
                        You are not in this class&apos;s top 10 yet. Only the top 10 are listed.
                      </p>
                    ) : (
                      <p className="mt-2 px-1 text-[11px] leading-5 text-ink-soft">
                        Highlighted rows match your display name — if a classmate shares your name,
                        both are highlighted.
                      </p>
                    )}
                  </>
                )}
              </section>
            );
          })}

          <p className="mt-7 px-1 text-[11px] leading-5 text-ink-soft">
            Only the top 10 students in each class are listed. Class XP is awarded by the server and
            cannot be edited from the app.
          </p>
        </>
      )}
    </section>
  );
}
