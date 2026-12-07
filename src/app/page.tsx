import Image from "next/image";
import Link from "next/link";

import { BrandMark } from "@/components/brand/nabta-logo";
import { Icon, type IconName } from "@/components/ui/icon";
import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { common } from "@/i18n/messages/common";
import { siteLanding } from "@/i18n/messages/site-landing";
import { getI18n, getMessages } from "@/i18n/server";
import { contactHref } from "@/lib/contact";
import { formatUsd, PLANS } from "@/lib/plans";

const POINT = "flex items-start gap-3";

export default async function LandingPage() {
  const { m, fmt, locale } = await getI18n(siteLanding);
  const c = await getMessages(common);
  const demo = contactHref("NABTA demo");

  const STUDENT_CARDS = [
    { ...m.students.plant, tone: "bg-forest-700 text-white", src: "/landing/student-home.png" },
    { ...m.students.question, tone: "bg-lime-500 text-charcoal", src: "/landing/student-challenge.png" },
    { ...m.students.buddy, tone: "bg-turquoise-500 text-charcoal", src: "/landing/student-buddy.png" },
  ];
  // The journey starts and ends with the teacher; the assistant does the three steps in between.
  const JOURNEY: { step: { title: string; body: string }; by: "teacher" | "assistant"; icon: IconName }[] = [
    { step: m.how.start, by: "teacher", icon: "profile" },
    { step: m.how.ask, by: "assistant", icon: "ask" },
    { step: m.how.find, by: "assistant", icon: "progress" },
    { step: m.how.help, by: "assistant", icon: "growth" },
    { step: m.how.report, by: "teacher", icon: "profile" },
  ];
  const TEACHER_POINTS = [m.teachers.who, m.teachers.approve, m.teachers.practice];
  const SCHOOL_POINTS = [m.schools.invite, m.schools.compare, m.schools.reports];
  const QUESTIONS = [m.faq.who, m.faq.ai, m.faq.buddy, m.faq.join, m.faq.data];

  return (
    <div className="bg-canvas text-ink" data-surface="landing">
      <SiteHeader />
      <main>
        <section className="bg-plant-800 text-white">
          <div className="mx-auto w-full max-w-[75rem] px-5 pt-14 sm:px-8 sm:pt-20">
            <div className="grid items-end gap-8 lg:grid-cols-[3fr_2fr]">
              <div>
                {/* The brand above the promise: the icon, the name, and the tagline on its own line. */}
                <div className="mb-6 flex items-center gap-4">
                  <BrandMark size={64} />
                  <div className="min-w-0">
                    <p className="text-3xl font-semibold leading-tight sm:text-4xl">{c.brandName}</p>
                    <p className="mt-1 text-base font-medium text-lime-300 sm:text-lg">{c.brandTagline}</p>
                  </div>
                </div>
                <h1 className="max-w-[18ch] text-balance text-4xl font-medium leading-[1.08] sm:text-6xl">{m.hero.title}</h1>
              </div>
              <div>
                <p className="max-w-[44ch] text-lg leading-8 text-white/85">{m.hero.body}</p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a className="press inline-flex min-h-12 items-center rounded-full bg-lime-500 px-6 text-base font-semibold text-charcoal hover:bg-lime-300" href={demo ?? "#start"}>{demo ? m.hero.requestDemo : m.hero.getStarted}</a>
                  <a className="press inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-base font-medium text-white hover:bg-white/10" href="#how">{m.hero.seeHow}</a>
                </div>
              </div>
            </div>
            <div className="mt-12 overflow-hidden rounded-t-xl bg-charcoal px-2 pt-2 sm:px-3 sm:pt-3">
              <Image alt={m.hero.imageAlt} className="block w-full rounded-t-lg" height={1600} priority src="/landing/student-wide.png" width={2560} />
            </div>
          </div>
        </section>

        <section className="scroll-mt-20 border-b border-line bg-surface py-16 sm:py-24" id="how">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <h2 className="max-w-[24ch] text-balance text-3xl font-medium leading-tight sm:text-5xl">{m.how.title}</h2>
            {/* The middle three steps repeat: a bracket over them on wide screens. */}
            <div aria-hidden="true" className="mt-10 hidden lg:grid lg:grid-cols-5 lg:gap-4">
              <div className="col-span-3 col-start-2 flex items-center justify-center gap-2 rounded-t-xl border-x-2 border-t-2 border-dashed border-plant-400 px-4 pb-3 pt-2 text-sm font-semibold text-plant-700">
                <Icon name="path" size={20} />{m.how.loop}
              </div>
            </div>
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-3 lg:grid-cols-5">
              {JOURNEY.map(({ step, by, icon }, index) => (
                <li
                  className={`flex flex-col rounded-xl p-5 ${by === "teacher" ? "bg-lime-100 text-charcoal" : "bg-plant-800 text-white"} ${index === JOURNEY.length - 1 ? "sm:col-span-2 lg:col-span-1" : ""}`}
                  key={step.title}
                >
                  <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${by === "teacher" ? "bg-white text-plant-800" : "bg-lime-500 text-charcoal"}`}>
                    <Icon name={by === "teacher" ? "profile" : "spark"} size={16} />{by === "teacher" ? m.how.teacher : m.how.assistant}
                  </span>
                  <Icon className={`mt-5 ${by === "teacher" ? "text-plant-600" : "text-lime-500"}`} name={icon} size={28} />
                  <h3 className="mt-3 text-xl font-semibold leading-snug">{fmt.fill(m.how.step, { n: index + 1, title: step.title })}</h3>
                  <p className={`mt-2 text-base leading-7 ${by === "teacher" ? "text-ink-soft" : "text-white/85"}`}>{step.body}</p>
                  {index === 3 ? <p className="mt-4 flex items-center gap-2 border-t border-white/20 pt-3 text-sm font-semibold text-lime-300 lg:hidden"><Icon name="path" size={20} />{m.how.loop}</p> : null}
                </li>
              ))}
            </ol>
            <p className="mt-8 flex max-w-[70ch] items-start gap-3 text-lg leading-7"><Icon className="mt-0.5 shrink-0 text-plant-600" name="check" size={24} />{m.how.note}</p>
          </div>
        </section>

        <section className="scroll-mt-20 py-16 sm:py-24" id="students">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <h2 className="max-w-[20ch] text-balance text-3xl font-medium leading-tight sm:text-5xl">{m.students.title}</h2>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {STUDENT_CARDS.map((card) => (
                <article className={`flex flex-col overflow-hidden rounded-xl ${card.tone}`} key={card.src}>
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

        <section className="scroll-mt-20 bg-lime-100 py-16 sm:py-24" id="teachers">
          <div className="mx-auto grid w-full max-w-[75rem] items-center gap-10 px-5 sm:px-8 lg:grid-cols-[2fr_3fr]">
            <div>
              <h2 className="text-balance text-3xl font-medium leading-tight sm:text-5xl">{m.teachers.title}</h2>
              <ul className="mt-6 space-y-3 text-lg leading-7">
                {TEACHER_POINTS.map((point) => <li className={POINT} key={point}><Icon className="mt-0.5 shrink-0 text-plant-600" name="check" size={24} />{point}</li>)}
              </ul>
            </div>
            <Image alt={m.teachers.imageAlt} className="block w-full rounded-xl border border-line" height={1600} src="/landing/teacher-studio.png" width={2560} />
          </div>
        </section>

        <section className="scroll-mt-20 bg-plant-800 py-16 text-white sm:py-24" id="schools">
          <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
            <div className="grid gap-8 lg:grid-cols-2">
              <h2 className="max-w-[16ch] text-balance text-3xl font-medium leading-tight sm:text-5xl">{m.schools.title}</h2>
              <div>
                <ul className="space-y-3 text-lg leading-7">
                  {SCHOOL_POINTS.map((point) => <li className={POINT} key={point}><Icon className="mt-0.5 shrink-0 text-lime-500" name="check" size={24} />{point}</li>)}
                </ul>
                <Link className="mt-6 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="/pricing">{fmt.fill(m.schools.plansFrom, { price: formatUsd(PLANS[0].monthly, locale) })}</Link>
              </div>
            </div>
            <Image alt={m.schools.imageAlt} className="mt-10 block w-full rounded-xl" height={1600} src="/landing/school.png" width={2560} />
          </div>
        </section>

        <section className="mx-auto w-full max-w-[75rem] scroll-mt-20 px-5 py-16 sm:px-8 sm:py-24" id="faq">
          <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
            <h2 className="text-balance text-3xl font-medium leading-tight sm:text-5xl">{m.faq.title}</h2>
            <div className="divide-y divide-line border-y border-line">
              {QUESTIONS.map(({ q: question, a: answer }) => (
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
            <h2 className="text-3xl font-medium leading-tight sm:text-5xl">{m.start.title}</h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              <div>
                <h3 className="text-xl font-semibold">{m.start.students}</h3>
                <p className="mt-2 leading-7 text-ink-soft">{m.start.studentsBody}</p>
                <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href="/register">{m.start.studentsLink}</Link>
              </div>
              <div>
                <h3 className="text-xl font-semibold">{m.start.teachers}</h3>
                <p className="mt-2 leading-7 text-ink-soft">{m.start.teachersBody}</p>
                <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href="/teacher-login">{m.start.teachersLink}</Link>
              </div>
              <div>
                <h3 className="text-xl font-semibold">{m.start.schools}</h3>
                <p className="mt-2 leading-7 text-ink-soft">{m.start.schoolsBody}</p>
                {demo
                  ? <a className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href={demo}>{m.hero.requestDemo}</a>
                  : <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-plant-700 underline underline-offset-4" href="/pricing">{m.start.comparePlans}</Link>}
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
