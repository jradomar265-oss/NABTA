import Link from "next/link";
import { requestSchoolProvisioning } from "@/app/actions/schools";
import { SchoolNav } from "@/features/schools/school-nav";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ notice?: string; error?: string }>;

export default async function SchoolPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  const { data: schools } = user && supabase
    ? await supabase.from("schools").select("id, name, status, created_at").order("created_at", { ascending: false })
    : { data: [] };
  const { data: requests } = user && supabase
    ? await supabase.from("school_provisioning_requests").select("id, school_name, status, created_at").order("created_at", { ascending: false }).limit(20)
    : { data: [] };

  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400">NABTA Axis</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">School workspace</h1>
        <p className="max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">
          School membership is separate from classroom enrollment. Existing standalone classrooms remain unchanged until explicitly mapped.
        </p>
      </header>

      {schools?.[0] ? <SchoolNav schoolId={schools[0].id} /> : null}
      {params.error ? <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">{params.error}</p> : null}
      {params.notice ? <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" role="status">{params.notice}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Your schools</h2>
        {schools?.length ? (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {schools.map((school) => (
              <li key={school.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{school.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{school.status} Â· {school.id}</p>
                </div>
                <div className="flex items-center gap-2"><Link href={`/teacher/school/classes?school=${school.id}`} className="text-xs font-semibold text-emerald-700 hover:underline">Classes</Link><Link href={`/teacher/school/teachers?school=${school.id}`} className="text-xs font-semibold text-emerald-700 hover:underline">Teachers</Link><Link href={`/teacher/school/students?school=${school.id}`} className="text-xs font-semibold text-emerald-700 hover:underline">Students</Link><Link href={`/teacher/school/assignments?school=${school.id}`} className="text-xs font-semibold text-emerald-700 hover:underline">Assignments</Link></div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No active school membership yet. Existing standalone classrooms are unaffected.</p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Request school provisioning</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Only trusted provisioning operators are authorized. The initial Owner must already be a teacher and must differ from the operator.
        </p>
        <form action={requestSchoolProvisioning} className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            School name
            <input name="schoolName" required maxLength={160} className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-950 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Initial Owner user ID
            <input name="ownerUserId" required placeholder="UUID of an existing teacher" className="h-11 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-950 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
          </label>
          <button type="submit" className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800">Request</button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Provisioning requests</h2>
        {requests?.length ? (
          <ul className="mt-4 divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="font-medium text-slate-900 dark:text-white">{request.school_name}</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{request.id}</span>
                <span className="text-xs uppercase tracking-wide text-slate-500">{request.status}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No requests yet.</p>}
        <p className="mt-4 text-xs leading-5 text-slate-500 dark:text-slate-400">
          Finalization and release activation are trusted server operations. Provisioning and activation are not exposed to student accounts.
        </p>
      </section>
    </main>
  );
}



