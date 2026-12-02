import type { Metadata } from "next";
import Link from "next/link";

import { SignInForm } from "@/app/login/sign-in-form";
import { BrandLockup } from "@/components/brand/nabta-logo";
import { Icon } from "@/components/icons";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Teacher sign in | NABTA",
  description: "Sign in to the NABTA teacher workspace.",
};

const TEACHER_POINTS = [
  "Plan lessons and review learning evidence",
  "Keep approval of academic decisions in your hands",
  "See progress across your classrooms",
];

export default function TeacherLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <TeacherLoginContent searchParams={searchParams} />;
}

async function TeacherLoginContent({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;

  return (
    <main className="auth-theme min-h-screen bg-canvas text-ink">
      <header className="mx-auto flex min-h-[76px] w-full max-w-[75rem] items-center justify-between gap-4 px-5 sm:px-10">
        <BrandLockup />
        <Link className="inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-bold text-ink-soft hover:bg-mint-50" href="/login">
          Student sign in
        </Link>
      </header>

      <div className="mx-auto grid w-full max-w-[75rem] gap-8 px-5 pb-10 pt-3 sm:px-10 lg:min-h-[calc(100vh-76px)] lg:grid-cols-[1fr_0.88fr] lg:items-center lg:gap-16 lg:pb-16">
        <section aria-labelledby="teacher-login-title" className="relative overflow-hidden rounded-[1.5rem] bg-[#173F35] px-6 py-8 text-white sm:px-10 sm:py-11 lg:px-12 lg:py-14">
          <div className="relative z-10">
            <span className="inline-flex min-h-8 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 text-[11px] font-extrabold uppercase tracking-[0.12em] text-white/90">
              <Icon name="school" size={16} /> Teacher workspace
            </span>
            <h1 className="mt-6 max-w-[16ch] text-[34px] font-extrabold leading-[1.05] sm:text-[44px]" id="teacher-login-title">
              A clearer view of learning starts here.
            </h1>
            <p className="mt-5 max-w-[46ch] text-[15px] leading-7 text-white/75">
              Bring lessons, classroom progress, and learning evidence into one place. NABTA supports your teaching; you stay in control of the decisions.
            </p>
            <ul className="mt-8 space-y-4">
              {TEACHER_POINTS.map((point) => (
                <li className="flex items-start gap-3 text-[14px] font-semibold leading-6 text-white/90" key={point}>
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-lime-400 text-forest-900">
                    <Icon name="check" size={14} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -end-20 size-72 rounded-full border-[34px] border-white/[0.06] sm:size-[26rem]" />
        </section>

        <section aria-label="Teacher sign-in form" className="mx-auto w-full max-w-md py-2 lg:py-8">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-plant-600">Welcome back</p>
          <h2 className="mt-3 text-[30px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[34px]">Sign in to teach</h2>
          <p className="mt-2 text-sm leading-6 text-ink-muted">Use the NABTA account provided by your school.</p>
          {params.error ? (
            <p className="mt-5 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p>
          ) : null}

          <div className="nb-card mt-6 p-5 sm:p-7">
            <OAuthButtons />
            <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
              <span className="h-px flex-1 bg-line" />
              or use email
              <span className="h-px flex-1 bg-line" />
            </div>
            <SignInForm configured={isSupabaseConfigured()} teacherMode />
          </div>
          <p className="mt-5 text-center text-xs leading-5 text-ink-muted">
            Your workspace is selected from your account role. Need an account? Ask your school administrator.
          </p>
        </section>
      </div>
    </main>
  );
}
