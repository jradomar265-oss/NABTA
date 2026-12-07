import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";
import { common } from "@/i18n/messages/common";
import { siteLanding } from "@/i18n/messages/site-landing";
import { getI18n, getMessages } from "@/i18n/server";

export async function SiteFooter() {
  const { m } = await getI18n(siteLanding);
  const c = await getMessages(common);
  const t = m.footer;
  const GROUPS = [
    { title: t.product, links: [[t.forStudents, "/#students"], [t.forTeachers, "/#teachers"], [t.forSchools, "/#schools"], [t.pricing, "/pricing"]] },
    { title: t.learnMore, links: [[t.how, "/#how"], [t.questions, "/#faq"], [t.help, "/help"], [t.studentData, "/student-data"], [t.getStarted, "/#start"]] },
    { title: t.signIn, links: [[t.students, "/login"], [t.teachersAndSchools, "/teacher-login"], [t.createStudent, "/register"]] },
  ];
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
        <div className="grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <BrandLockup size={40} />
            <p className="mt-3 text-sm text-ink-muted">{c.brandTagline}</p>
          </div>
          {GROUPS.map((group) => (
            <nav aria-label={group.title} key={group.title}>
              <h2 className="text-sm font-semibold text-ink">{group.title}</h2>
              <ul className="mt-2">
                {group.links.map(([label, href]) => (
                  <li key={href}><Link className="inline-flex min-h-11 items-center text-sm text-ink-soft hover:text-plant-700 hover:underline" href={href}>{label}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="border-t border-line py-5 text-xs text-ink-muted">© 2026 {c.brandName}</p>
      </div>
    </footer>
  );
}
