import { schoolAnalytics } from "@/i18n/messages/school-analytics";
import { getMessages } from "@/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ColumnLabel = keyof typeof schoolAnalytics.en.csv.columns;

const REPORTS = {
  classes: {
    rpc: "school_class_analytics",
    columns: [
      ["class_name", "class_name"],
      ["teacher_name", "teacher_name"],
      ["student_count", "student_count"],
      ["active_students", "active_students_7"],
      ["assignment_count", "assignment_count"],
      ["study_rate", "study_rate"],
      ["average_score", "average_score"],
      ["last_activity", "last_activity"],
    ],
  },
  students: {
    rpc: "list_school_students",
    columns: [
      ["display_name", "display_name"],
      ["membership_status", "membership_status"],
      ["enrollment_count", "enrollment_count"],
      ["class_names", "class_names"],
    ],
  },
  summary: {
    rpc: "school_overview",
    columns: [
      ["students", "students"],
      ["teachers", "teachers"],
      ["classes", "classes"],
      ["active_students", "active_students_summary"],
      ["assigned_lessons", "assigned_lessons"],
      ["study_rate", "study_rate"],
      ["average_score", "average_score"],
    ],
  },
} as const satisfies Record<string, { rpc: string; columns: readonly (readonly [string, ColumnLabel])[] }>;

/** Names are user input: a leading = + - @ would run as a formula in a spreadsheet. */
function cell(value: unknown) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

// The database function decides what this user may see.
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const t = (await getMessages(schoolAnalytics)).csv;
  const query = new URL(request.url).searchParams;
  const schoolId = query.get("school");
  const type = query.get("type") ?? "classes";
  if (!supabase || !schoolId || !Object.hasOwn(REPORTS, type)) return new Response(t.notFound, { status: 404 });

  const report = REPORTS[type as keyof typeof REPORTS];
  const { data, error } = await supabase.rpc(report.rpc, { p_school_id: schoolId });
  if (error) return new Response(t.notAllowed, { status: 403 });

  const rows = (data ?? []) as Record<string, unknown>[];
  const csv = [
    report.columns.map(([, label]) => cell(t.columns[label])).join(","),
    ...rows.map((row) => report.columns.map(([key]) => cell(row[key])).join(",")),
  ].join("\r\n");

  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nabta-school-${type}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
