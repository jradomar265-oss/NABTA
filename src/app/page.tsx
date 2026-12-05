import Image from "next/image";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { contactHref } from "@/lib/contact";
import { aed, PLANS } from "@/lib/plans";

const STUDENT_CARDS = [
  { title: "Lessons grow a plant", body: "Each lesson is a leaf. Tap one to see what is next.", tone: "bg-forest-700 text-white", src: "/landing/student-home.png", alt: "Student home on a phone, with lessons drawn as leaves of a plant" },
  { title: "One question at a time", body: "Answers are checked on the server, and understanding earns XP.", tone: "bg-lime-500 text-charcoal", src: "/landing/student-challenge.png", alt: "A challenge question on a phone with four answers to choose from" },
  { title: "A buddy that gives hints", body: "It explains the lesson and never hands over challenge answers.", tone: "bg-turquoise-500 text-charcoal", src: "/landing/student-buddy.png", alt: "The study buddy on a phone" },
];

const STEPS = [
  { title: "Assign", body: "The teacher saves a lesson, approves its objectives and gives it to a class." },
  { title: "Learn", body: "The student studies it and asks the buddy when something is unclear." },
  { title: "Check", body: "A published challenge shows what was understood." },
  { title: "Support", body: "The teacher sees the weakest objective and plans practice for it." },
];

const TEACHER_POINTS = ["See who needs support, and why", "Approve every objective and question before students see it", "Plan practice for one objective, then check what changed"];
const SCHOOL_POINTS = ["Invite teachers and students, and place them in classes", "Compare classes and follow the school week by week", "Download reports, and keep a log of every change"];

const QUESTIONS = [
  ["Who is NABTA for?", "Students in grades 6 to 12, their teachers, and the people who run their school."],
  ["Does AI decide anything about a student?", "No. AI drafts objectives, questions and practice. A teacher approves each one before students see it."],
  ["Can teachers see what students ask the buddy?", "Yes, and students are told so before they ask."],
  ["How does a student join?", "With an invitation from the school, or with the class code from a teacher."],
  ["Can another school see our data?", "No. Each school sees only its own people, classes and results."],
];

const POINT = "flex items-start gap-3";

export default function LandingPage() {
  const demo = contactHref("NABTA demo");

  return (
    <div className="bg-canvas text-ink" data-surface="landing">
      <SiteHeader />
      <main>
        <section className="bg-plant-800 text-white">
          <div className="mx-auto w-full max-w-[75rem] px-5 pt-14 sm:px-8 sm:pt-20">
            <div className="grid items-end gap-8 lg:grid-cols-[3fr_2fr]">
              <h1 className="max-w-[13ch] text-balance text-5xl font-medium leading-[1.05] sm:text-7xl">A calmer way to learn, and to teach</h1>
              <div>
                <p className="max-w-[44ch] text-lg leading-8 text-white/85">NABTA turns every assigned lesson into the next step, and shows teachers where to help. For grades 6 to 12.</p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a className="press inline-flex min-h-12 items-center rounded-full bg-lime-500 px-6 text-base font-semibold text-charcoal hover:bg-lime-300" href={demo ?? "#start"}>{demo ? "Request a demo" : "Get started"}</a>
                  <a className="press inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-base font-medium text-white hover:bg-white/10" href="#how">See how it works</a>
                </div>
              </div>
            </div>
            <div className="mt-12 overflow-hidden rounded-t-xl bg-charcoal px-2 pt-2 sm:px-3 sm:pt-3">
              <Image alt="NABTA student home with a plant of lessons, the week's activity and an open class competition" className="block w-full rounded-t-lg" height={1600} priority src="/landing/student-wide.png" width={2560} />
            </div>
          </div>
        </section>

        <section className="scroll-mt-20 py-16 sm:py-24" id="students">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <h2 className="max-w-[20ch] text-balance text-3xl font-medium leading-tight sm:text-5xl">Students always know what is next</h2>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {STUDENT_CARDS.map((card) => (
                <article className={`flex flex-col overflow-hidden rounded-xl ${card.tone}`} key={card.title}>
                  <div className="p-6">
                    <h3 className="text-balance text-2xl font-semibold leading-tight">{card.title}</h3>
                    <p className="mt-2 text-base leading-7">{card.body}</p>
                  </div>
                  <div className="mx-auto mt-auto h-96 w-[78%] overflow-hidden rounded-t-xl border-x-4 border-t-4 border-charcoal bg-charcoal">
                    <Image alt={card.alt} className="block w-full" height={1688} src={card.src} width={780} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="scroll-mt-20 border-t border-line bg-surface py-16 sm:py-24" id="how">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <h2 className="text-3xl font-medium leading-tight sm:text-5xl">How a lesson travels</h2>
            <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li className="border-t-2 border-plant-400 pt-5" key={step.title}>
                  <h3 className="text-xl font-semibold">{index + 1}. {step.title}</h3>
                  <p className="mt-2 text-base leading-7 text-ink-soft">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="scroll-mt-20 bg-lime-100 py-16 sm:py-24" id="teachers">
          <div className="mx-auto grid w-full max-w-[75rem] items-center gap-10 px-5 sm:px-8 lg:grid-cols-[2fr_3fr]">
            <div>
              <h2 className="text-balance text-3xl font-medium leading-tight sm:text-5xl">Teachers see where to help</h2>
              <ul className="mt-6 space-y-3 text-lg leading-7">
                {TEACHER_POINTS.map((point) => <li className={POINT} key={point}><Icon className="mt-0.5 shrink-0 text-plant-600" name="check" size={24} />{point}</li>)}
              </ul>
            </div>
            <Image alt="NABTA teacher overview with students who need support and understanding by objective" className="block w-full rounded-xl border border-line" height={1600} src="/landing/teacher-studio.png" width={2560} />
          </div>
        </section>

        <section className="scroll-mt-20 bg-plant-800 py-16 text-white sm:py-24" id="schools">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <div className="grid gap-8 lg:grid-cols-2">
              <h2 className="max-w-[16ch] text-balance text-3xl font-medium leading-tight sm:text-5xl">One place to run the whole school</h2>
              <div>
                <ul className="space-y-3 text-lg leading-7">
                  {SCHOOL_POINTS.map((point) => <li className={POINT} key={point}><Icon className="mt-0.5 shrink-0 text-lime-500" name="check" size={24} />{point}</li>)}
                </ul>
                <Link className="mt-6 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="/pricing">Plans from {aed(PLANS[0].monthly)} a month</Link>
              </div>
            </div>
            <Image alt="NABTA school overview with totals, the plan and results by class" className="mt-10 block w-full rounded-xl" height={1600} src="/landing/school.png" width={2560} />
          </div>
        </section>

        <section className="mx-auto w-full max-w-[75rem] scroll-mt-20 px-5 py-16 sm:px-8 sm:py-24" id="faq">
          <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
            <h2 className="text-balance text-3xl font-medium leading-tight sm:text-5xl">Questions schools ask</h2>
            <div className="divide-y divide-line border-y border-line">
              {QUESTIONS.map(([question, answer]) => (
                <details className="group" key={question}>
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-medium [&::-webkit-details-marker]:hidden">
                    {question}
                    <span aria-hidden="true" className="text-2xl font-normal text-plant-600 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-[60ch] pb-5 leading-7 text-ink-soft">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="scroll-mt-20 border-t border-line bg-surface py-16 sm:py-24" id="start">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <h2 className="text-3xl font-medium leading-tight sm:text-5xl">Start here</h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              <div>
                <h3 className="text-xl font-semibold">Students</h3>
                <p className="mt-2 leading-7 text-ink-soft">Create an account, then enter the class code from your teacher.</p>
                <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href="/register">Create a student account</Link>
              </div>
              <div>
                <h3 className="text-xl font-semibold">Teachers</h3>
                <p className="mt-2 leading-7 text-ink-soft">Sign in with the account your school set up for you.</p>
                <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href="/teacher-login">Open the teacher workspace</Link>
              </div>
              <div>
                <h3 className="text-xl font-semibold">Schools</h3>
                <p className="mt-2 leading-7 text-ink-soft">The NABTA team sets up your school, its plan and its first administrator.</p>
                {demo
                  ? <a className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href={demo}>Request a demo</a>
                  : <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href="/pricing">Compare the plans</Link>}
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
