import type { Metadata } from "next";

import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { siteStudentData } from "@/i18n/messages/site-student-data";
import { getI18n, getMessages } from "@/i18n/server";
import { contactHref } from "@/lib/contact";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages(siteStudentData);
  return { title: m.metaTitle, description: m.metaDescription };
}

export default async function StudentDataPage() {
  const { m, fmt } = await getI18n(siteStudentData);
  const contact = contactHref("Student data"); // i18n-ignore: email subject read by the NABTA team

  // Every line here describes what the code does today. Change the page when the code changes.
  const PARTS: { title: string; items: string[] }[] = [
    { title: m.stored.title, items: [m.stored.account, m.stored.work, m.stored.questions] },
    { title: m.access.title, items: [m.access.student, m.access.teacher, m.access.school] },
    { title: m.services.title, items: [m.services.payments, m.services.google] },
    { title: m.ai.title, items: [m.ai.assistant, m.ai.agent, m.ai.speech] },
    { title: m.limits.title, items: [m.limits.grades, m.limits.approval, m.limits.daily] },
    { title: m.retention.title, items: [m.retention.body] },
  ];

  return (
    <div className="bg-canvas text-ink">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <h1 className="text-balance text-4xl font-medium leading-tight sm:text-5xl">{m.title}</h1>
        <p className="mt-4 text-lg leading-8 text-ink-soft">{m.lead}</p>
        {PARTS.map((part) => (
          <section className="mt-10" key={part.title}>
            <h2 className="text-xl font-semibold">{part.title}</h2>
            <ul className="mt-3 list-disc space-y-2 ps-5 leading-7 text-ink-soft">{part.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        ))}
        <section className="mt-10">
          <h2 className="text-xl font-semibold">{m.rights.title}</h2>
          <p className="mt-3 leading-7 text-ink-soft">
            {m.rights.body}
            {contact ? fmt.rich(m.rights.contact, { link: (chunk) => <a className="font-medium text-plant-700 underline underline-offset-4" href={contact}>{chunk}</a> }) : null}
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
