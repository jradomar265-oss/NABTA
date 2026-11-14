import Link from "next/link";

import { Icon } from "@/components/icons";

const BENEFITS = [
  {
    icon: "book" as const,
    title: "A path, not a pile of tasks",
    body: "Every assigned lesson lands on one learning path. Students always see what is next, what is done, and what is waiting.",
  },
  {
    icon: "bot" as const,
    title: "A study buddy that stays grounded",
    body: "The companion explains the lesson the student is on, gives hints, and never hands over challenge answers.",
  },
  {
    icon: "award" as const,
    title: "Evidence teachers can read",
    body: "Accuracy per objective with sample sizes, and an explicit insufficient-evidence state instead of a guess.",
  },
];

const STEPS = [
  { n: "01", title: "Assign", body: "A teacher saves lesson material and assigns it to a class." },
  { n: "02", title: "Learn", body: "The student studies the lesson and asks the buddy when stuck." },
  { n: "03", title: "Prove", body: "A published challenge is graded on the server; XP follows the result." },
  { n: "04", title: "Grow", body: "The teacher sees which objective needs support and plans practice." },
];

function PhoneFrame({ src, alt, label }: { src: string; alt: string; label: string }) {
  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-[2rem] border border-line bg-white p-2 shadow-[0_24px_60px_-32px_rgba(13,26,19,.45)]">
        <img alt={alt} className="block w-full rounded-[1.6rem]" height={844} src={src} width={390} />
      </div>
      <figcaption className="mt-3 text-center text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">{label}</figcaption>
    </figure>
  );
}

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-white text-ink" data-surface="landing">
      {/* nav */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[72px] w-full max-w-[1180px] items-center justify-between gap-6 px-5 sm:px-8">
          <Link aria-label="NABTA home" className="flex items-center gap-2.5" href="/">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-lime-500 text-sm font-extrabold text-forest-900">N</span>
            <span className="text-[17px] font-extrabold tracking-[-0.02em]">NABTA</span>
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <a className="rounded-full px-3 py-2 text-[13px] font-bold text-ink-soft hover:bg-mint-50" href="#students">For students</a>
            <a className="rounded-full px-3 py-2 text-[13px] font-bold text-ink-soft hover:bg-mint-50" href="#teachers">For teachers</a>
            <a className="rounded-full px-3 py-2 text-[13px] font-bold text-ink-soft hover:bg-mint-50" href="#how">How it works</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link className="hidden min-h-11 items-center rounded-full px-4 text-[13px] font-bold text-ink-soft hover:bg-mint-50 sm:flex" href="/login">
              Sign in
            </Link>
            <Link className="inline-flex min-h-11 items-center rounded-full bg-lime-500 px-5 text-[13px] font-extrabold text-forest-900 hover:bg-lime-600" href="/login">
              Enter NABTA
            </Link>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-mint-50 via-white to-white">
        <div className="mx-auto grid w-full max-w-[1180px] items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[1.02fr_0.98fr] lg:py-20">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-forest-700">Learn. Play. Grow.</p>
            <h1 className="mt-4 max-w-[15ch] text-[42px] font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-[56px]">
              A calmer way to learn, and to teach.
            </h1>
            <p className="mt-5 max-w-[46ch] text-[16px] leading-8 text-ink-soft">
              NABTA turns each assigned lesson into the next step on one path — with a study buddy beside the student and the evidence a teacher needs to help.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link className="inline-flex min-h-12 items-center justify-center rounded-full bg-lime-500 px-6 text-[14px] font-extrabold text-forest-900 shadow-[0_16px_32px_-18px_rgba(150,220,79,.9)] hover:bg-lime-600" href="/login">
                Enter NABTA
              </Link>
              <a className="inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-white px-6 text-[14px] font-extrabold text-ink-soft hover:bg-mint-50" href="#how">
                See how it works
              </a>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-line pt-6">
              <div><dt className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">For</dt><dd className="mt-1 text-[13px] font-bold">Grades 6–12</dd></div>
              <div><dt className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">Roles</dt><dd className="mt-1 text-[13px] font-bold">Student · Teacher</dd></div>
              <div><dt className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">Works on</dt><dd className="mt-1 text-[13px] font-bold">Phone · Desktop</dd></div>
            </dl>
          </div>
          <div className="mx-auto w-full max-w-[330px] lg:max-w-[360px]">
            <PhoneFrame alt="NABTA student home showing the next lesson on the learning path" label="Student home" src="/landing/student-home.png" />
          </div>
        </div>
      </section>

      {/* product preview */}
      <section className="border-y border-line/70 bg-white" id="students">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-forest-700">The student experience</p>
              <h2 className="mt-3 max-w-[22ch] text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[38px]">
                One screen tells a student exactly where they are.
              </h2>
            </div>
            <p className="max-w-[38ch] text-[13.5px] leading-6 text-ink-muted">
              These are captures from the running product — the same screens a student uses today.
            </p>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            <PhoneFrame alt="NABTA student home" label="Home" src="/landing/student-home.png" />
            <PhoneFrame alt="NABTA study buddy screen" label="Study buddy" src="/landing/student-buddy.png" />
            <PhoneFrame alt="NABTA student profile with XP and achievements" label="Profile" src="/landing/student-profile.png" />
          </div>
        </div>
      </section>

      {/* benefits */}
      <section className="bg-mint-50/60">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8 lg:py-20">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-forest-700">Why NABTA</p>
          <h2 className="mt-3 max-w-[26ch] text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[38px]">
            Built around the work, not around a dashboard.
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {BENEFITS.map((benefit) => (
              <article className="rounded-2xl border border-line bg-white p-6 shadow-[0_10px_30px_-24px_rgba(13,26,19,.4)]" key={benefit.title}>
                <span className="grid size-11 place-items-center rounded-xl bg-lime-50 text-forest-700 ring-1 ring-lime-500/40">
                  <Icon name={benefit.icon} size={20} />
                </span>
                <h3 className="mt-4 text-[15px] font-extrabold tracking-[-0.01em]">{benefit.title}</h3>
                <p className="mt-2 text-[13px] leading-6 text-ink-muted">{benefit.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* how it works */}
      <section className="bg-white" id="how">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8 lg:py-20">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-forest-700">How it works</p>
          <h2 className="mt-3 max-w-[24ch] text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[38px]">
            Four steps, one continuous path.
          </h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <li className="rounded-2xl border border-line bg-white p-5" key={step.n}>
                <span className="text-[11px] font-extrabold tracking-[0.14em] text-lime-600">{step.n}</span>
                <h3 className="mt-2 text-[15px] font-extrabold">{step.title}</h3>
                <p className="mt-1.5 text-[12.5px] leading-6 text-ink-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* teacher */}
      <section className="border-y border-line/70 bg-mint-50/60" id="teachers">
        <div className="mx-auto grid w-full max-w-[1180px] items-center gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-20">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-forest-700">The teacher workspace</p>
            <h2 className="mt-3 max-w-[20ch] text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">
              Classes, lessons and evidence in one calm place.
            </h2>
            <p className="mt-4 max-w-[44ch] text-[14px] leading-7 text-ink-soft">
              Create a class, save a lesson, approve the objectives students will see, then read accuracy per objective with sample sizes attached. Practice can be planned for a single objective, and a follow-up check measures what moved.
            </p>
            <ul className="mt-6 space-y-2.5">
              {["Classes with join codes", "Objectives generated, then approved by you", "Evidence with sample sizes", "Targeted practice and follow-up"].map((item) => (
                <li className="flex items-start gap-2.5 text-[13.5px] font-semibold text-ink-soft" key={item}>
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-lime-500 text-forest-900"><Icon name="check" size={16} /></span>
                  {item}
                </li>
              ))}
            </ul>
            <Link className="mt-7 inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-white px-6 text-[14px] font-extrabold text-ink-soft hover:bg-mint-50" href="/login">
              Open the teacher workspace
            </Link>
          </div>
          <div className="overflow-hidden rounded-[1.6rem] border border-line bg-white p-2 shadow-[0_28px_70px_-40px_rgba(13,26,19,.5)]">
            <div className="flex items-center gap-1.5 px-3 py-2">
              <span className="size-2 rounded-full bg-line-strong" />
              <span className="size-2 rounded-full bg-line-strong" />
              <span className="size-2 rounded-full bg-line-strong" />
              <span className="ml-3 text-[10px] font-bold text-ink-muted">NABTA · Teacher studio</span>
            </div>
            <img alt="NABTA teacher studio with classes, lesson library and evidence" className="block w-full rounded-[1.2rem]" height={900} src="/landing/teacher-studio.png" width={1440} />
          </div>
        </div>
      </section>

      {/* final cta */}
      <section className="bg-white">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8 lg:py-20">
          <div className="overflow-hidden rounded-[2rem] border border-lime-500/40 bg-gradient-to-br from-lime-50 via-lime-50 to-mint-50 px-6 py-12 text-center sm:px-10">
            <h2 className="mx-auto max-w-[24ch] text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[38px]">
              Start where the next lesson begins.
            </h2>
            <p className="mx-auto mt-4 max-w-[48ch] text-[14px] leading-7 text-ink-soft">
              Sign in with the account your school or classroom provided. Teachers and students use the same product, from different sides of it.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link className="inline-flex min-h-12 items-center justify-center rounded-full bg-lime-500 px-7 text-[14px] font-extrabold text-forest-900 hover:bg-lime-600" href="/login">
                Enter NABTA
              </Link>
              <a className="inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 text-[14px] font-extrabold text-ink-soft ring-1 ring-line hover:bg-mint-50" href="#students">
                Review the screens
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* footer */}
      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-lime-500 text-xs font-extrabold text-forest-900">N</span>
            <span className="text-[13px] font-extrabold tracking-[-0.01em]">NABTA</span>
            <span className="text-[12px] font-semibold text-ink-muted">Learn. Play. Grow.</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-5 text-[12.5px] font-bold text-ink-muted">
            <a className="hover:text-forest-700" href="#students">Students</a>
            <a className="hover:text-forest-700" href="#teachers">Teachers</a>
            <a className="hover:text-forest-700" href="#how">How it works</a>
            <Link className="hover:text-forest-700" href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
