import Link from "next/link";

import { BrandLockup } from "@/components/brand/nabta-logo";

const GROUPS = [
  { title: "Product", links: [["For students", "/#students"], ["For teachers", "/#teachers"], ["For schools", "/#schools"], ["Pricing", "/pricing"]] },
  { title: "Learn more", links: [["How it works", "/#how"], ["Questions", "/#faq"], ["Student data", "/student-data"], ["Get started", "/#start"]] },
  { title: "Sign in", links: [["Students", "/login"], ["Teachers and schools", "/teacher-login"], ["Create a student account", "/register"]] },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
        <div className="grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <BrandLockup size={40} />
            <p className="mt-3 text-sm text-ink-muted">Learn. Play. Grow.</p>
          </div>
          {GROUPS.map((group) => (
            <nav aria-label={group.title} key={group.title}>
              <h2 className="text-sm font-semibold text-ink">{group.title}</h2>
              <ul className="mt-2">
                {group.links.map(([label, href]) => (
                  <li key={label}><Link className="inline-flex min-h-11 items-center text-sm text-ink-soft hover:text-plant-700 hover:underline" href={href}>{label}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="border-t border-line py-5 text-xs text-ink-muted">© 2026 NABTA</p>
      </div>
    </footer>
  );
}
