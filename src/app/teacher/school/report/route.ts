import { createSupabaseServerClient } from "@/lib/supabase/server";

const REPORTS = {
  classes: {
    rpc: "school_class_analytics",
    columns: [
      ["class_name", "Class"],
      ["teacher_name", "Teacher"],
      ["student_count", "Students"],
      ["active_students", "Active (7 days)"],
      ["assignment_count", "Assigned lessons"],
      ["study_rate", "Lessons studied %"],
      ["average_score", "Average best score %"],
      ["last_activity", "Last activity"],
    ],
  },
  students: {
    rpc: "list_school_students",
    columns: [
      ["display_name", "Student"],
      ["membership_status", "Status"],
      ["enrollment_count", "Classes"],
      ["class_names", "Class names"],
    ],
  },
  summary: {
    rpc: "school_overview",
    columns: [
      ["students", "Students"],
      ["teachers", "Teachers"],
      ["classes", "Classes"],
      ["active_students", "Active students (7 days)"],
      ["assigned_lessons", "Assigned lessons"],
      ["study_rate", "Lessons studied %"],
      ["average_score", "Average best score %"],
    ],
  },
} as const;

/** Names are user input: a leading = + - @ would run as a formula in a spreadsheet. */
function cell(value: unknown) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

// The database function decides what this user may see.
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const query = new URL(request.url).searchParams;
  const schoolId = query.get("school");
  const type = query.get("type") ?? "classes";
  if (!supabase || !schoolId || !Object.hasOwn(REPORTS, type)) return new Response("Not found", { status: 404 });

  const report = REPORTS[type as keyof typeof REPORTS];
  const { data, error } = await supabase.rpc(report.rpc, { p_school_id: schoolId });
  if (error) return new Response("Not allowed", { status: 403 });

  const rows = (data ?? []) as Record<string, unknown>[];
  const csv = [
    report.columns.map(([, label]) => cell(label)).join(","),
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
