import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "@/app/actions/auth";
import { updateStudentProfile } from "@/app/actions/learning";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons";

const ACHIEVEMENTS: Record<string, { title: string; description: string }> = {
  first_quest: { title: "First Quest", description: "Submitted your first challenge." },
  perfect_score: { title: "Perfect Score", description: "Every answer correct on a challenge." },
  steady_learner: { title: "Steady Learner", description: "Completed three different challenges." },
};

type MembershipRow = { classroom_id: string; classrooms: { name: string } | { name: string }[] | null };

function first<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function StudentProfilePage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const params = await searchParams;
  const profile = await requireRole("student");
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
    ? await supabase.from("submissions").select("id")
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

  return (
    <section>
      <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-3">
        <Link aria-label="Back" className="grid size-11 place-items-center rounded-full border border-line bg-white text-ink-soft" href="/student">
          <Icon name="chevron-left" size={20} />
        </Link>
        <h1 className="truncate text-center text-base font-bold tracking-[-0.01em]">Profile</h1>
        <span />
      </div>

      <div className="nb-card mt-5 p-5">
        {params.notice === "profile-updated" ? (
          <p className="mb-4 rounded-xl bg-lime-soft px-3 py-2 text-sm font-semibold text-forest-800" role="status">Profile updated.</p>
        ) : null}
        {params.error ? (
          <p className="mb-4 rounded-xl bg-peach px-3 py-2 text-sm font-semibold text-ink" role="alert">{params.error}</p>
        ) : null}
        <div className="flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-full bg-lime-soft text-2xl font-extrabold text-forest-800 ring-2 ring-white">
            {displayName.trim().charAt(0).toUpperCase() || "N"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xl font-extrabold tracking-[-0.02em]">{displayName}</p>
            <span className="mt-1 inline-flex rounded-full bg-lime-soft px-2.5 py-0.5 text-xs font-extrabold text-forest-800">Level {level} learner</span>
          </div>
        </div>
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs font-bold text-ink-muted">
            <span>{intoLevel} / 100 XP to level {level + 1}</span>
            <span>{xp} XP total</span>
          </div>
          <div
            aria-label={"Level progress: " + intoLevel + "%"}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={intoLevel}
            className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-mint"
            role="progressbar"
          >
            <span className="block h-full rounded-full bg-gradient-to-r from-lime-600 to-lime-500" style={{ width: intoLevel + "%" }} />
          </div>
        </div>
      </div>

      <form action={updateStudentProfile} className="nb-card mt-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold tracking-[-0.02em]">Edit profile</h2>
            <p className="mt-1 text-[12.5px] leading-5 text-ink-muted">Your name and learner marker are visible in your learning space.</p>
          </div>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lime-soft text-forest-800"><Icon name="user" size={16} /></span>
        </div>
        <label className="mt-4 block text-xs font-bold text-ink-soft" htmlFor="profile-display-name">Display name</label>
        <input
          className="mt-1 min-h-11 w-full rounded-xl border border-line-strong bg-white px-3 text-sm outline-none focus:border-plant-500"
          defaultValue={displayName}
          id="profile-display-name"
          maxLength={80}
          name="displayName"
          required
        />
        <fieldset className="mt-4">
          <legend className="text-xs font-bold text-ink-soft">Learner marker</legend>
          <div className="mt-2 flex gap-2">
            {[
              { key: "sprout", label: "Sprout", glyph: "🌱" },
              { key: "sun", label: "Sun", glyph: "☀️" },
              { key: "leaf", label: "Leaf", glyph: "🍃" },
            ].map((marker) => (
              <label className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-white px-2 text-sm font-bold text-ink-soft has-[:checked]:border-plant-500 has-[:checked]:bg-lime-soft" key={marker.key}>
                <input className="sr-only" defaultChecked={avatarKey === marker.key} name="avatarKey" type="radio" value={marker.key} />
                <span aria-hidden="true">{marker.glyph}</span>
                {marker.label}
              </label>
            ))}
          </div>
        </fieldset>
        <button className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-plant-600 px-4 text-sm font-bold text-white hover:bg-plant-700" type="submit">
          Save profile
        </button>
      </form>

      <div className="nb-card mt-4 grid grid-cols-3 gap-2 p-5">
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="grid size-9 place-items-center rounded-full bg-lavender text-forest-800"><Icon name="sparkles" size={16} /></span>
          <span className="text-xl font-extrabold leading-none">{xp}</span>
          <span className="text-[11px] font-semibold text-ink-muted">XP points</span>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="grid size-9 place-items-center rounded-full bg-peach text-forest-800"><Icon name="award" size={16} /></span>
          <span className="text-xl font-extrabold leading-none">{challenges}</span>
          <span className="text-[11px] font-semibold text-ink-muted">Challenges</span>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="grid size-9 place-items-center rounded-full bg-sky text-forest-800"><Icon name="book" size={16} /></span>
          <span className="text-xl font-extrabold leading-none">{studiedLessons}/{totalLessons}</span>
          <span className="text-[11px] font-semibold text-ink-muted">Lessons started</span>
        </div>
      </div>
      <p className="mt-3 px-2 text-center text-[11px] leading-5 text-ink-muted">
        XP is awarded once per challenge and calculated on the server. Understanding earns more than speed.
      </p>

      <h2 className="mt-7 text-base font-extrabold tracking-[-0.02em]">Achievements</h2>
      {achievements.length === 0 ? (
        <p className="nb-card mt-3 p-5 text-sm text-ink-muted">Nothing yet. Complete a challenge to earn your first badge.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {achievements.map((achievement) => {
            const meta = ACHIEVEMENTS[achievement.code] ?? { title: achievement.code, description: "" };
            return (
              <li className="s-tile flex items-center gap-3 p-3" key={achievement.code}>
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lime-soft text-forest-800"><Icon name="award" size={20} /></span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-bold">{meta.title}</span>
                  <span className="block text-[13px] text-ink-muted">{meta.description}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-7 text-base font-extrabold tracking-[-0.02em]">Saved</h2>
      <ul className="mt-3 space-y-2.5">
        <li className="s-tile flex items-center gap-3 p-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lime-soft text-forest-800"><Icon name="book" size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Saved resources</span>
            <span className="block text-[13px] text-ink-muted">Your bookmarked notes &amp; lessons</span>
          </span>
          <Icon className="shrink-0 text-ink-muted" name="chevron-right" size={20} />
        </li>
        <li className="s-tile flex items-center gap-3 p-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky text-forest-800"><Icon name="target" size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Practice history</span>
            <span className="block text-[13px] text-ink-muted">What you have completed so far</span>
          </span>
          <Icon className="shrink-0 text-ink-muted" name="chevron-right" size={20} />
        </li>
      </ul>

      <h2 className="mt-7 text-base font-extrabold tracking-[-0.02em]">My classes</h2>
      {((memberships ?? []) as MembershipRow[]).length > 0 ? (
        <ul className="mt-3 space-y-2.5">
          {((memberships ?? []) as MembershipRow[]).map((membership) => (
            <li className="s-tile flex items-center gap-3 p-3" key={membership.classroom_id}>
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky text-forest-800"><Icon name="layers" size={20} /></span>
              <span className="text-[15px] font-bold">{first(membership.classrooms)?.name ?? "Class"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nb-card mt-3 p-5 text-sm text-ink-muted">You have not joined a class yet. Enter your class code on Home.</p>
      )}

      <form action={signOut} className="mt-8">
        <button className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-white text-sm font-bold text-ink-soft" type="submit">
          <Icon name="log-out" size={16} />
          Sign out
        </button>
      </form>
    </section>
  );
}
