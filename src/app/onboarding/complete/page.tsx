import Link from "next/link";
import { redirect } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function OnboardingCompletePage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role, display_name, avatar_key, onboarding_completed").eq("id", user.id).maybeSingle();
  if (!profile) redirect("/login?profile=missing");
  if (profile.role === "teacher") redirect("/teacher");
  if (!profile.onboarding_completed) redirect("/onboarding");

  const { data: membership } = await supabase.from("classroom_memberships").select("classroom_id, classrooms(name)").eq("student_id", user.id).limit(1).maybeSingle();
  if (!membership) redirect("/onboarding?step=class");

  const classroom = (membership as { classrooms?: { name?: string } | { name?: string }[] | null }).classrooms;
  const classroomName = Array.isArray(classroom) ? classroom[0]?.name : classroom?.name;

  return (
    <main className="auth-theme grid min-h-screen place-items-center bg-[radial-gradient(circle_at_50%_0%,#e8f5d8_0,transparent_45%),#f7f6ef] px-5 py-10 text-ink">
      <div className="w-full max-w-lg text-center">
        <div className="relative mx-auto grid size-24 place-items-center rounded-full bg-white shadow-[0_20px_60px_-30px_rgba(19,58,39,0.5)] ring-1 ring-lime-500/50">
          <span aria-hidden="true" className="absolute inset-3 rounded-full border border-dashed border-forest-700/20" />
          <Icon className="text-forest-800" name="sprout" size={28} />
        </div>
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-forest-700">You&apos;re in</p>
        <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-[-0.045em]">Ready to grow, {profile.display_name}.</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-ink-muted">
          Your space is ready{classroomName ? ` in ${classroomName}` : ""}. Your lessons, progress and XP will grow with every step you take.
        </p>
        <div className="mx-auto mt-6 grid max-w-sm gap-2 text-left">
          {[
            { icon: "book" as const, label: "Your lessons are organized by chapter." },
            { icon: "growth" as const, label: "Progress and XP stay with your account." },
            { icon: "leaf" as const, label: "Take it one small step at a time." },
          ].map((item) => (
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-white/80 p-3 text-xs font-semibold text-ink-soft" key={item.label}>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-lime-soft text-forest-800"><Icon name={item.icon} size={16} /></span>
              {item.label}
            </div>
          ))}
        </div>
        <Link className="mt-7 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-forest-800 px-5 text-sm font-bold text-white" href="/student">
          Enter NABTA <Icon name="arrow-right" size={16} />
        </Link>
        <p className="mt-3 text-[11px] text-ink-muted">You can update your profile later from your account.</p>
      </div>
    </main>
  );
}
