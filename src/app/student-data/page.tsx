import type { Metadata } from "next";

import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { contactHref } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Student data | NABTA",
  description: "What NABTA stores about students, who can see it, and what is sent to an AI provider.",
};

// Every line here describes what the code does today. Change the page when the code changes.
const PARTS: { title: string; items: string[] }[] = [
  {
    title: "What is stored",
    items: [
      "Account: email address, display name and role.",
      "School work: classes, lessons opened, answers, scores, points and rewards.",
      "Questions asked to the study assistant, with its answers.",
    ],
  },
  {
    title: "Who can see it",
    items: [
      "A student sees their own work.",
      "A teacher sees the students in their own classes, including questions asked to the study assistant.",
      "School owners and admins see the students and classes of their own school.",
    ],
  },
  {
    title: "What goes to an AI provider",
    items: [
      "When live AI is on, the study assistant sends the lesson text, the question and the last few questions and answers. It does not add the student's name or email. Students should not write personal details in a question.",
      "The follow-up agent sends class totals and common mistakes, and the lesson text when it prepares questions. It does not add student names.",
      "If a student speaks a question, the browser turns speech into text, and some browsers use their maker's service for that.",
    ],
  },
  {
    title: "What AI may not do",
    items: [
      "It does not give grades, points or rewards.",
      "Practice prepared by the follow-up agent reaches students only after a teacher approves it.",
      "Each student can ask the study assistant up to 30 questions a day.",
    ],
  },
  {
    title: "How long it is kept",
    items: ["Data stays until it is deleted on request. There is no automatic deletion yet."],
  },
];

export default function StudentDataPage() {
  const contact = contactHref("Student data");
  return (
    <div className="bg-canvas text-ink">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <h1 className="text-balance text-4xl font-medium leading-tight sm:text-5xl">Student data</h1>
        <p className="mt-4 text-lg leading-8 text-ink-soft">NABTA is used by students in grades 6 to 12, so most of them are minors. This page says what is stored, who sees it, and what AI receives.</p>
        {PARTS.map((part) => (
          <section className="mt-10" key={part.title}>
            <h2 className="text-xl font-semibold">{part.title}</h2>
            <ul className="mt-3 list-disc space-y-2 ps-5 leading-7 text-ink-soft">{part.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        ))}
        <section className="mt-10">
          <h2 className="text-xl font-semibold">Ask, correct or delete</h2>
          <p className="mt-3 leading-7 text-ink-soft">
            Parents and students can ask their school to see, correct or delete this data.
            {contact ? <> You can also <a className="font-medium text-plant-700 underline underline-offset-4" href={contact}>write to NABTA</a>.</> : null}
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}