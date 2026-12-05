import Link from "next/link";

import { startFollowUpAgent } from "@/app/actions/follow-up-agent";
import { Alert, buttonClasses, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { DECISION_TITLE, type RunRow } from "@/features/follow-up-agent/outcome";
import type { Decision } from "@/lib/agent/follow-up/policy";
import { isLiveAgent } from "@/lib/agent/follow-up/server";
import { requireRole } from "@/lib/auth/require-role";
import { AXIS_LEVELS, classAxisLevel } from "@/lib/schools/axis";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ error?: string; class?: string }>;

// The agent keeps working after the response, and needs this long at most.
export const maxDuration = 180;

const STEPS = [
  ["Reads the results", "Every approved objective in the class, without student names."],
  ["Finds the weak point", "If there are too few answers, it says so and stops."],
  ["Prepares practice", "Questions and a follow-up check, as a draft only you can see. From Axis Expanded."],
  ["You decide", "Students get nothing until you approve it."],
  ["Compares the result", "Before and after, when enough students have finished."],
];

export default async function FollowUpAgentPage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const [{ data: classRows }, { data: runRows }] = await Promise.all([
    supabase.from("classrooms").select("id, name").eq("teacher_id", profile.id).order("name"),
    supabase.from("main_agent_runs").select("id, goal, classroom_id, status, started_at").eq("teacher_id", profile.id).not("classroom_id", "is", null).order("started_at", { ascending: false }).limit(12),
  ]);
  const classes = (classRows ?? []) as { id: string; name: string }[];
  const levels = new Map(await Promise.all(classes.map(async (room) => [room.id, await classAxisLevel(supabase, room.id)] as const)));
  const levelName = (id: string) => AXIS_LEVELS.find((level) => level.id === levels.get(id))?.name;
  const open = classes.filter((room) => levelName(room.id));
  const runs = (runRows ?? []) as Pick<RunRow, "id" | "goal" | "classroom_id" | "status" | "started_at">[];
  const { data: resultRows } = runs.length
    ? await supabase.from("main_agent_events").select("run_id, payload").eq("type", "result").in("run_id", runs.map((run) => run.id))
    : { data: [] };
  const decisions = new Map(((resultRows ?? []) as { run_id: string; payload: { decision: Decision } }[]).map((row) => [row.run_id, row.payload.decision]));
  const label = (run: (typeof runs)[number]) => {
    const decision = decisions.get(run.id);
    if (run.status === "running") return "Not finished";
    if (!decision) return "Stopped";
    return decision === "practice_ready" && run.status === "completed" ? "You decided on the practice" : DECISION_TITLE[decision];
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-medium leading-tight text-ink sm:text-4xl">NABTA Axis</h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-ink-muted">The learning follow-up agent finds what one class has not understood yet, prepares practice for it, and checks whether the next answers improved.</p>
      </header>
      {params.error ? <Alert tone="error">{params.error}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          {classes.length && !open.length ? <EmptyState description="Ask a school owner to renew it. Your lessons and classes still work." icon="lock" title="Your school has no active plan" /> : classes.length ? (
            <form action={startFollowUpAgent} className="space-y-5">
              <label className="block text-sm text-ink-soft">Class
                <select className="nb-input mt-1 font-normal" defaultValue={open.find((room) => room.id === params.class)?.id ?? open[0].id} name="classroomId">
                  {classes.map((room) => <option disabled={!levelName(room.id)} key={room.id} value={room.id}>{room.name} ({levelName(room.id) ?? "no active plan"})</option>)}
                </select>
              </label>
              <label className="block text-sm text-ink-soft">What do you want to follow up? (optional)
                <textarea className="nb-input mt-1 font-normal" maxLength={500} name="goal" placeholder="Find what this class needs most help with." rows={3} />
              </label>
              <PendingSubmitButton className={buttonClasses("primary", "lg")} pendingLabel="Starting…"><Icon name="spark" size={20} />Start the agent</PendingSubmitButton>
              <p className="text-sm text-ink-muted">{isLiveAgent() ? "Live AI is on." : "Offline mode: fixed rules choose each step and no AI model is used."}</p>
            </form>
          ) : <EmptyState description="Create a class first, then come back." icon="school" title="You do not lead a class yet" />}
        </section>

        <ol className="space-y-4 rounded-xl bg-plant-50 p-5 sm:p-6">
          {STEPS.map(([title, text], index) => (
            <li className="flex gap-3" key={title}>
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-plant-600 text-sm font-medium text-white">{index + 1}</span>
              <span className="min-w-0 text-sm leading-6 text-ink-soft"><span className="block font-medium text-ink">{title}</span>{text}</span>
            </li>
          ))}
        </ol>
      </div>

      {runs.length ? (
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Earlier runs</h2>
          <ul className="mt-2 divide-y divide-line">
            {runs.map((run) => (
              <li key={run.id}>
                <Link className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 py-3 hover:underline" href={`/teacher/agent/${run.id}`}>
                  <span className="font-medium text-ink">{label(run)}</span>
                  <span className="text-sm text-ink-muted">{classes.find((room) => room.id === run.classroom_id)?.name ?? "Class"}, {new Date(run.started_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}