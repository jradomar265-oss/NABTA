import Link from "next/link";
import { SignInForm } from "@/app/login/sign-in-form";
import { Icon } from "@/components/icons";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <Link aria-label="NABTA home" className="mx-auto flex min-h-11 w-fit items-center gap-3" href="/">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-lime text-lg font-extrabold">N</span>
          <span className="text-xl font-extrabold tracking-tight">NABTA</span>
        </Link>

        <div className="grid place-items-center pt-8">
          <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-forest text-lime shadow-[0_14px_30px_-12px_rgba(31,44,37,0.7)]">
            <Icon name="bot" size={28} />
          </span>
        </div>
        <h1 className="mt-5 text-center text-[2rem] font-semibold leading-tight tracking-tight">Good to have you back.</h1>
        <p className="mt-2 text-center text-sm leading-6 text-muted">Use the account provided by your school or classroom.</p>

        <div className="nb-card mt-7 p-6">
          <SignInForm configured={isSupabaseConfigured()} />
        </div>
        <p className="mt-6 text-center text-xs leading-5 text-muted">Need access? Ask your teacher or school administrator.</p>
      </div>
    </main>
  );
}