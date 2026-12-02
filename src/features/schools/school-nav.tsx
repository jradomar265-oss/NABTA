import Link from "next/link";

export function SchoolNav({ schoolId }: { schoolId: string }) {
  const query = `?school=${encodeURIComponent(schoolId)}`;
  return (
    <nav aria-label="School operations" className="flex flex-wrap gap-2">
      <Link href={`/teacher/school${query}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Overview</Link>
      <Link href={`/teacher/school/teachers${query}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Teachers</Link>
      <Link href={`/teacher/school/students${query}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Students</Link>
      <Link href={`/teacher/school/classes${query}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Classes</Link>
      <Link href={`/teacher/school/assignments${query}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Assignments</Link>
    </nav>
  );
}
