import type { Metadata } from "next";
import type { ReactNode } from "react";

import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { siteHelp } from "@/i18n/messages/site-help";
import { getI18n, getMessages } from "@/i18n/server";
import { contactHref } from "@/lib/contact";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages(siteHelp);
  return { title: m.metaTitle, description: m.metaDescription };
}

const LINK = "font-medium text-plant-700 underline underline-offset-4";
const path = (chunk: ReactNode) => <span className="ltr-value">{chunk}</span>;

export default async function HelpPage() {
  const { m, fmt } = await getI18n(siteHelp);
  const contact = contactHref("NABTA help");

  // Every step names a page and a button that exist today. Change this page when the app changes.
  const GUIDES: { id: string; title: string; intro: string; steps: string[] }[] = [
    { id: "schools", title: m.schools.title, intro: m.schools.intro, steps: Object.values(m.schools.steps) },
    { id: "teachers", title: m.teachers.title, intro: m.teachers.intro, steps: Object.values(m.teachers.steps) },
    { id: "axis", title: m.axis.title, intro: m.axis.intro, steps: Object.values(m.axis.steps) },
    { id: "students", title: m.students.title, intro: m.students.intro, steps: Object.values(m.students.steps) },
  ];
  const LIMITS = [m.limits.csv, m.limits.emails, m.limits.roles];

  return (
    <div className="bg-canvas text-ink">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <h1 className="text-balance text-4xl font-medium leading-tight sm:text-5xl">{m.title}</h1>
        <p className="mt-4 text-lg leading-8 text-ink-soft">{m.lead}</p>
        <nav aria-label={m.guidesLabel} className="mt-6 flex flex-wrap gap-2">
          {GUIDES.map((guide) => (
            <a className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm font-medium text-ink hover:bg-mint-50" href={`#${guide.id}`} key={guide.id}>{guide.title}</a>
          ))}
        </nav>
        {GUIDES.map((guide) => (
          <section aria-labelledby={`${guide.id}-title`} className="mt-12 scroll-mt-24" id={guide.id} key={guide.id}>
            <h2 className="text-2xl font-semibold" id={`${guide.id}-title`}>{guide.title}</h2>
            <p className="mt-2 leading-7 text-ink-soft">{fmt.rich(guide.intro, { path })}</p>
            <ol className="mt-4 list-decimal space-y-2 ps-5 leading-7 text-ink-soft">{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
          </section>
        ))}
        <section aria-labelledby="limits-title" className="mt-12">
          <h2 className="text-2xl font-semibold" id="limits-title">{m.limits.title}</h2>
          <ul className="mt-4 list-disc space-y-2 ps-5 leading-7 text-ink-soft">{LIMITS.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
        <section aria-labelledby="more-title" className="mt-12">
          <h2 className="text-2xl font-semibold" id="more-title">{m.more.title}</h2>
          <p className="mt-3 leading-7 text-ink-soft">
            {fmt.rich(m.more.studentData, { link: (chunk) => <a className={LINK} href="/student-data">{chunk}</a> })}
            {contact ? fmt.rich(m.more.contact, { link: (chunk) => <a className={LINK} href={contact}>{chunk}</a> }) : null}
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
