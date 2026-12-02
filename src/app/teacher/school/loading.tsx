export default function SchoolLoading() {
  return (
    <main className="mx-auto w-full max-w-5xl animate-pulse space-y-8 px-4 py-8 sm:px-6 lg:px-8" aria-busy="true" aria-label="Loading school workspace">
      <div className="space-y-3">
        <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-9 w-72 max-w-full rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-full max-w-2xl rounded bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="h-48 rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900" />
      <div className="h-64 rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900" />
    </main>
  );
}
