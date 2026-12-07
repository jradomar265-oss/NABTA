import Link from "next/link";
import { redirect } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { authOnboarding } from "@/i18n/messages/auth-onboarding";
import { getI18n } from "@/i18n/server";
import { homeFor } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function OnboardingCompletePage() {
  const { m, fmt } = await getI18n(authOnboarding);
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role, display_name, avatar_key, onboarding_completed").eq("id", user.id).maybeSingle();
  if (!profile) redirect("/login?profile=missing");
  if (profile.role !== "student") redirect(homeFor(profile.role));
  if (!profile.onboarding_completed) redirect("/onboarding");

  const { data: membership } = await supabase.from("classroom_memberships").select("classroom_id, classrooms(name)").eq("student_id", user.id).limit(1).maybeSingle();
  if (!membership) redirect("/onboarding?step=class");

  const classroom = (membership as { classrooms?: { name?: string } | { name?: string }[] | null }).classrooms;
  const classroomName = Array.isArray(classroom) ? classroom[0]?.name : classroom?.name;

  return (
    <main data-surface="student" className="grid min-h-screen place-items-center bg-canvas px-4 py-8 text-ink">
      <div className="w-full max-w-lg rounded-xl bg-forest-700 p-6 text-center text-white sm:p-10">
        <div aria-hidden="true" className="plant" style={{ "--leaves": 3 } as React.CSSProperties}>
          <svg className="plant-stem" fill="none" viewBox="0 0 320 328">
            <ellipse className="fill-forest-900" cx="160" cy="312" rx="120" ry="14" />
            <path className="stroke-lime-500" d="M160 310V111" pathLength={1} strokeLinecap="round" strokeWidth="7" />
          </svg>
          <span className="plant-tip text-gold-300" style={{ "--i": 3 } as React.CSSProperties}><Icon name="flower" size={28} /></span>
          {[0, 1, 2].map((index) => (
            <span className="plant-leaf" data-side={index % 2 === 0 ? "right" : "left"} key={index} style={{ "--i": index } as React.CSSProperties}>
              <svg className="leaf" viewBox="0 0 112 68"><path className="fill-lime-500" d="M2 56C8 18 48 0 108 8C104 50 56 72 2 56Z" /></svg>
              <span className="text-charcoal"><Icon name="check" size={24} /></span>
            </span>
          ))}
        </div>
        <h1 className="mt-6 text-balance text-3xl font-semibold leading-tight sm:text-4xl">{fmt.fill(m.complete.title, { name: profile.display_name })}</h1>
        <p className="mx-auto mt-3 max-w-sm text-base leading-7 text-white">
          {classroomName ? fmt.fill(m.complete.bodyWithClass, { classroom: classroomName }) : m.complete.body}
        </p>
        <Link className="pop pop-gold mt-7" href="/student">{m.complete.openHome}</Link>
      </div>
    </main>
  );
}