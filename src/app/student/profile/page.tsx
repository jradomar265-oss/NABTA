import { redirect } from "next/navigation";

import { signOut } from "@/app/actions/auth";
import { updateStudentProfile } from "@/app/actions/learning";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { studentProfile } from "@/i18n/messages/student-profile";
import { common } from "@/i18n/messages/common";

/** Achievement codes in display order; their words are in the studentProfile catalogue. */
const ACHIEVEMENTS = ["first_quest", "perfect_score", "steady_learner"] as const;

type MembershipRow = { classroom_id: string; classrooms: { name: string } | { name: string }[] | null };

function first<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function StudentProfilePage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const params = await searchParams;
  const profile = await requireRole("student");
  const { m, fmt } = await getI18n(studentProfile);
  const { m: shared } = await getI18n(common);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  const { data: student } = user && supabase
    ? await supabase.from("profiles").select("display_name, xp, level, avatar_key, onboarding_completed").eq("id", user.id).maybeSingle()
    : { data: null };
  if (student && !student.onboarding_completed) redirect("/student");

  const { data: memberships } = user && supabase
    ? await supabase.from("classroom_memberships").select("classroom_id, classrooms(name)").eq("student_id", user.id)
    : { data: [] };
  const { data: achievementRows } = user && supabase
    ? await supabase.from("achievements").select("code, earned_at").eq("student_id", user.id).order("earned_at", { ascending: true })
    : { data: [] };
  const { data: assignmentRows } = user && supabase
    ? await supabase.from("lesson_assignments").select("id").order("assigned_at", { ascending: true })
    : { data: [] };
  const { data: studyRows } = user && supabase
    ? await supabase.from("lesson_study_progress").select("assignment_id").eq("student_id", user.id)
    : { data: [] };
  const { data: submissionRows } = user && supabase
    ? await supabase.from("submissions").select("id, assessments!inner(kind)").eq("student_id", user.id).eq("assessments.kind", "challenge")
    : { data: [] };

  const displayName = (student?.display_name as string | undefined) ?? profile.display_name;
  const avatarKey = (student?.avatar_key as string | undefined) ?? "sprout";
  const xp = (student?.xp as number | undefined) ?? 0;
  const level = (student?.level as number | undefined) ?? 1;
  const intoLevel = Math.max(0, xp) % 100;
  const achievements = (achievementRows ?? []) as { code: string; earned_at: string }[];
  const totalLessons = (assignmentRows ?? []).length;
  const studiedLessons = (studyRows ?? []).length;
  const challenges = (submissionRows ?? []).length;

  const rooms = (memberships ?? []) as MembershipRow[];

  return (
    <section>
      <h1 className="sr-only">{m.title}</h1>
      {params.notice === "profile-updated" ? <p className="mb-4 rounded-lg bg-lime-100 px-4 py-3 text-sm font-medium text-forest-700" role="status">{m.updated}</p> : null}
      {params.error ? <p className="mb-4 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}

      <div className="rounded-xl bg-forest-700 p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <span className="grid size-20 shrink-0 place-items-center rounded-full bg-gold-300 text-charcoal">
            <Icon name={avatarKey === "sun" || avatarKey === "leaf" ? avatarKey : "sprout"} size={28} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-3xl font-semibold">{displayName}</p>
            <p className="text-base text-white">{fmt.fill(m.level, { level: fmt.number(level) })}</p>
          </div>
          <dl className="flex gap-6 sm:gap-8">
            {[[fmt.number(xp), m.stats.xp], [fmt.number(challenges), m.stats.challenges], [`${fmt.number(studiedLessons)}/${fmt.number(totalLessons)}`, m.stats.lessons]].map(([value, label]) => (
              <div className="flex flex-col-reverse" key={label}>
                <dt className="text-sm text-white">{label}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div aria-label={m.progressLabel} aria-valuemax={100} aria-valuemin={0} aria-valuenow={intoLevel} className="mt-6 h-4 overflow-hidden rounded-full bg-forest-900" role="progressbar">
          <div className="fill-in h-full rounded-full bg-gold-300" style={{ width: `${intoLevel}%` }} />
        </div>
        <p className="mt-2 text-sm text-white">{fmt.fill(m.toNext, { xp: fmt.number(100 - intoLevel), level: fmt.number(level + 1) })}</p>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold text-ink">{m.achievementsTitle}</h2>
            <ul className="mt-4 grid grid-cols-3 gap-3 text-center">
              {ACHIEVEMENTS.map((code) => {
                const meta = m.achievements[code];
                const earned = achievements.some((achievement) => achievement.code === code);
                return (
                  <li key={code}>
                    <span className={`mx-auto grid size-16 place-items-center rounded-full ${earned ? "bg-gold-300 text-charcoal" : "bg-mint-100 text-ink-muted"}`}>
                      <Icon name={earned ? "trophy" : "lock"} size={24} />
                    </span>
                    <span className="mt-2 block text-sm font-medium text-ink">{meta.title}<span className="sr-only">{earned ? m.earned : m.notEarned}</span></span>
                    <span className="mt-1 block text-xs leading-5 text-ink-muted">{meta.description}</span>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold text-ink">{m.classesTitle}</h2>
            {rooms.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {rooms.map((room) => <li className="rounded-full bg-lime-100 px-4 py-2 text-sm font-medium text-forest-700" key={room.classroom_id}>{first(room.classrooms)?.name ?? m.fallbackClass}</li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-ink-muted">{m.noClasses}</p>}
          </section>
        </div>
        <div className="space-y-4">
          <form action={updateStudentProfile} className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold text-ink">{m.editTitle}</h2>
            <label className="mt-4 block text-sm font-medium text-ink-soft" htmlFor="profile-display-name">{m.displayName}</label>
            <input
              className="mt-1 min-h-12 w-full rounded-lg border border-line-strong bg-surface px-4 text-base"
              defaultValue={displayName}
              id="profile-display-name"
              maxLength={80}
              name="displayName"
              required
            />
            <fieldset className="mt-4">
              <legend className="text-sm font-medium text-ink-soft">{m.marker}</legend>
              <div className="mt-2 flex gap-2">
                {(["sprout", "sun", "leaf"] as const).map((key) => ({ key, label: m.markers[key] })).map((marker) => (
                  <label className="press flex min-h-20 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-line bg-surface px-2 text-sm font-medium text-ink-soft has-[:checked]:border-plant-600 has-[:checked]:bg-lime-100 has-[:checked]:text-forest-700 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-plant-600" key={marker.key}>
                    <input className="sr-only" defaultChecked={avatarKey === marker.key} name="avatarKey" type="radio" value={marker.key} />
                    <Icon name={marker.key} size={24} />
                    {marker.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <button className="pop mt-5 w-full" type="submit">
              {m.save}
            </button>
          </form>
          <form action={signOut}>
            <button className="press flex min-h-12 w-full items-center justify-center rounded-full border border-line-strong bg-surface text-sm font-medium text-ink-soft" type="submit">{shared.actions.signOut}</button>
          </form>
        </div>
      </div>
    </section>
  );
}
