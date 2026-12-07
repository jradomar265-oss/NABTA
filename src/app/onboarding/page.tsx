import { redirect } from "next/navigation";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { SchoolInvitations } from "@/features/schools/school-invitations";
import { authOnboarding } from "@/i18n/messages/auth-onboarding";
import { getMessages } from "@/i18n/server";
import { homeFor } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { OnboardingFlow } from "./onboarding-flow";

type Step = "welcome" | "profile" | "class";

export default async function StudentOnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string; error?: string; notice?: string }> }) {
  const params = await searchParams;
  const m = await getMessages(authOnboarding);
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role, display_name, avatar_key, onboarding_completed").eq("id", user.id).maybeSingle();
  if (!profile) redirect("/login?profile=missing");
  if (profile.role !== "student") redirect(homeFor(profile.role));

  const { data: membership } = await supabase.from("classroom_memberships").select("classroom_id").eq("student_id", user.id).limit(1).maybeSingle();
  if (profile.onboarding_completed && membership) redirect("/student");

  const initialStep: Step = params.step === "profile" || params.step === "class"
    ? params.step
    : profile.avatar_key
      ? "class"
      : "welcome";

  return (
    <main data-surface="student" className="min-h-screen bg-canvas px-4 py-6 text-ink sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <BrandLockup size={38} />
        {params.notice === "school-joined" ? (
          <p className="mt-5 rounded-lg border border-line bg-surface px-4 py-3 text-sm font-semibold text-ink" role="status">
            {m.schoolJoined}
          </p>
        ) : null}
        <SchoolInvitations supabase={supabase} />
        <div className="mt-6 sm:mt-8">
          <OnboardingFlow initialName={profile.display_name} initialAvatar={profile.avatar_key ?? "sprout"} initialStep={initialStep} error={params.error} />
        </div>
      </div>
    </main>
  );
}