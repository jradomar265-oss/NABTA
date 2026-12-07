import { schoolPeople } from "@/i18n/messages/school-people";
import { getMessages } from "@/i18n/server";

export default async function SchoolLoading() {
  const m = await getMessages(schoolPeople);
  return (
    <div className="mx-auto w-full max-w-5xl animate-pulse space-y-8 px-4 py-8 sm:px-6 lg:px-8" aria-busy="true" aria-label={m.loading}>
      <div className="space-y-3">
        <div className="h-3 w-28 rounded bg-surface-muted" />
        <div className="min-h-11 w-72 max-w-full rounded bg-surface-muted" />
        <div className="h-4 w-full max-w-2xl rounded bg-surface-muted" />
      </div>
      <div className="h-48 rounded-xl border border-line bg-mint-50" />
      <div className="h-64 rounded-xl border border-line bg-mint-50" />
    </div>
  );
}
