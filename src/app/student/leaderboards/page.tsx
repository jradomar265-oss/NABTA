import Link from "next/link";

import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClassTop10Row, StudentClassroom } from "@/lib/competitions/contract";
import { loadStudentLeaderboardView } from "@/lib/competitions/queries";
import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { studentLeaderboards } from "@/i18n/messages/student-leaderboards";

type Text = Messages<typeof studentLeaderboards.en>;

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

const PODIUM = [
  { place: "order-2", step: "h-32 bg-gold-300", size: "size-16 bg-gold-300" },
  { place: "order-1", step: "h-24 bg-lime-500", size: "size-14 bg-lime-500" },
  { place: "order-3", step: "h-16 bg-lime-300", size: "size-14 bg-lime-300" },
];

/** The first three rows of a class, as steps. Two students who tie keep the rank the server gave them. */
function Podium({ rows, ownName, t, fmt }: { rows: LeaderboardRow[]; ownName: string; t: Text; fmt: Formatter }) {
  return (
    <ol className="mx-auto grid max-w-xl grid-cols-3 items-end gap-2 px-3 pt-6 sm:gap-4">
      {rows.map((row, index) => {
        const look = PODIUM[index];
        return (
          <li className={`min-w-0 text-center ${look.place}`} key={`${row.rank}-${row.display_name}-${index}`}>
            <span aria-hidden="true" className={`mx-auto grid place-items-center rounded-full text-xl font-semibold text-charcoal ${look.size}`}>
              {(row.display_name || "S").trim().charAt(0).toUpperCase()}
            </span>
            <span className="mt-2 block truncate text-base font-semibold text-ink">{row.display_name || t.fallbackStudent}</span>
            <span className="block text-sm text-ink-muted">
              {fmt.fill(row.display_name.trim() === ownName ? t.xpYou : t.xp, { xp: fmt.number(row.class_xp) })}
            </span>
            <span className={`podium-step mt-3 grid place-items-center rounded-t-lg text-3xl font-semibold text-charcoal ${look.step}`}>
              <span className="sr-only">{t.rank}</span>{fmt.number(row.rank)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function LeaderboardEntry({ row, isCurrent, t, fmt }: { row: LeaderboardRow; isCurrent: boolean; t: Text; fmt: Formatter }) {
  return (
    <li className={`flex min-h-16 items-center gap-4 px-5 py-2 ${isCurrent ? "bg-lime-100" : ""}`}>
      <span className="w-8 shrink-0 text-center text-base font-semibold tabular-nums text-ink-soft">
        <span className="sr-only">{t.rank}</span>
        {fmt.number(row.rank)}
      </span>
      <span className="min-w-0 flex-1 break-words text-base font-medium text-ink">
        {isCurrent ? fmt.fill(t.you, { name: row.display_name || t.fallbackStudent }) : row.display_name || t.fallbackStudent}
      </span>
      <span className="shrink-0 text-sm font-medium tabular-nums text-ink-soft">{fmt.fill(t.xp, { xp: fmt.number(row.class_xp) })}</span>
    </li>
  );
}

function OwnStandingCard({
  displayName,
  xp,
  level,
  t,
  fmt,
}: {
  displayName: string;
  xp: number;
  level: number;
  t: Text;
  fmt: Formatter;
}) {
  const initial = displayName.trim().charAt(0).toUpperCase() || "N";

  return (
    <section aria-label={t.totalLabel} className="mt-5 flex flex-wrap items-center gap-4 rounded-xl bg-forest-700 p-5 text-white">
      <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-gold-300 text-xl font-semibold text-charcoal">{initial}</span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-xl font-semibold">{displayName}</p>
        <p className="text-sm text-white">{fmt.fill(t.totalBody, { level: fmt.number(level) })}</p>
      </div>
      <p className="text-3xl font-semibold tabular-nums">{fmt.number(xp)} <span className="text-base font-normal">XP</span></p>
    </section>
  );
}

export default async function StudentLeaderboardsPage() {
  const profile = await requireRole("student");
  const { m: t, fmt } = await getI18n(studentLeaderboards);
  const view = await loadStudentLeaderboardView();

  if (view.status === "unconfigured") {
    return (
      <section>
          <h1 className="s-title">{t.title}</h1>
        <div className="nb-card mt-5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800"
            >
              <Icon name="award" />
            </span>
            <div>
              <p className="text-base font-semibold">{t.unconfiguredTitle}</p>
              <p className="mt-1 text-xs leading-6 text-ink-muted">
                {t.unconfiguredBody}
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
      <h1 className="s-title">{t.title}</h1>
      <p className="mt-2 max-w-xl text-base text-ink-muted">
        {t.intro}
      </p>

      <OwnStandingCard displayName={displayName} fmt={fmt} level={level} t={t} xp={xp} />

      {view.classrooms.length === 0 ? (
        <div className="nb-card mt-5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-turquoise-50 text-forest-800"
            >
              <Icon name="school" />
            </span>
            <div>
              <p className="text-base font-semibold">{t.noClassTitle}</p>
              <p className="mt-1 text-xs leading-6 text-ink-muted">
                {t.noClassBody}
              </p>
              <Link className="nb-btn nb-btn-lime press mt-3" href="/student">
                {t.goHome}
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          {hasDuplicateClassNames ? (
            <p className="mt-4 px-1 text-xs leading-5 text-ink-soft">
              {t.duplicateNames}
            </p>
          ) : null}
          {sections.map((section) => {
            const ownMatches = section.rows.filter(
              (row) => row.display_name.trim() === ownName,
            );

            return (
              <section
                aria-label={fmt.fill(t.sectionLabel, { name: section.name })}
                className="mt-4 overflow-hidden rounded-xl border border-line bg-surface"
                key={section.id}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-5 pt-5">
                  <h2 className="min-w-0 break-words text-lg font-semibold text-ink">
                    {section.name}
                  </h2>
                  <p className="t-meta shrink-0 text-ink-soft">{t.top10}</p>
                </div>

                {section.rows.length === 0 ? (
                  <p className="p-5 text-sm text-ink-muted">
                    {t.noRanking}
                  </p>
                ) : (
                  <>
                    {section.rows.length >= 3 ? <Podium fmt={fmt} ownName={ownName} rows={section.rows.slice(0, 3)} t={t} /> : null}
                    {section.rows.length !== 3 ? (
                      <ol aria-label={fmt.fill(t.listLabel, { name: section.name })} className="divide-y divide-line border-t border-line">
                        {section.rows.slice(section.rows.length >= 3 ? 3 : 0).map((row, rowIndex) => (
                          <LeaderboardEntry
                            isCurrent={row.display_name.trim() === ownName}
                            key={`${row.classroomName}-${row.rank}-${row.display_name}-${rowIndex}`}
                            fmt={fmt}
                            row={row}
                            t={t}
                          />
                        ))}
                      </ol>
                    ) : null}
                    {ownMatches.length === 0 ? (
                      <p className="border-t border-line px-5 py-3 text-xs leading-5 text-ink-muted">
                        {t.notInTop}
                      </p>
                    ) : (
                      <p className="border-t border-line px-5 py-3 text-xs leading-5 text-ink-muted">
                        {t.matchedByName}
                      </p>
                    )}
                  </>
                )}
              </section>
            );
          })}

          <p className="mt-7 px-1 text-xs leading-5 text-ink-soft">
            {t.footer}
          </p>
        </>
      )}
    </section>
  );
}
