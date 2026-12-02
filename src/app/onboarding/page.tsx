import { redirect } from "next/navigation";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/ui/icon";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { OnboardingFlow } from "./onboarding-flow";

type Step = "welcome" | "profile" | "class";

export default async function StudentOnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string; error?: string }> }) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role, display_name, avatar_key, onboarding_completed").eq("id", user.id).maybeSingle();
  if (!profile) redirect("/login?profile=missing");
  if (profile.role === "teacher") redirect("/teacher");

  const { data: membership } = await supabase.from("classroom_memberships").select("classroom_id").eq("student_id", user.id).limit(1).maybeSingle();
  if (profile.onboarding_completed && membership) redirect("/student");

  const initialStep: Step = params.step === "profile" || params.step === "class"
    ? params.step
    : profile.avatar_key
      ? "class"
      : "welcome";

  return (
    <main className="auth-theme min-h-screen bg-[radial-gradient(circle_at_15%_0%,#eef8df_0,transparent_38%),radial-gradient(circle_at_90%_100%,#e8f4ea_0,transparent_35%),#f7f6ef] px-4 py-6 text-ink sm:px-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <BrandLockup size={38} />
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted"><Icon name="lock" size={16} /> Secure student setup</span>
      </div>
      <div className="mx-auto mt-6 flex w-full max-w-5xl justify-center sm:mt-10">
        <OnboardingFlow initialName={profile.display_name} initialAvatar={profile.avatar_key ?? "sprout"} initialStep={initialStep} error={params.error} />
      </div>
      <p className="mx-auto mt-6 max-w-md text-center text-[11px] leading-5 text-ink-muted">
        Your teacher provides the class code. Need help? Ask your teacher or school administrator.
      </p>
    </main>
  );
}
