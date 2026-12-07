import Link from "next/link";
import type { ReactNode } from "react";

import { buttonClasses, Input, inputClasses } from "@/components/ui";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n, getMessages } from "@/i18n/server";

const PAGE_SIZE = 25;

/** Search and one optional filter above a school list. Plain GET, so the result can be linked. */
export async function ListSearch({
  schoolId,
  label,
  query,
  filter,
  children,
}: {
  schoolId: string;
  label: string;
  query: string;
  filter?: { name: string; label: string; value: string; options: { value: string; label: string }[] };
  children?: ReactNode;
}) {
  const t = (await getMessages(schoolPeople)).list;
  return (
    <form className="flex flex-wrap items-end gap-3" role="search">
      <input name="school" type="hidden" value={schoolId} />
      <label className="min-w-0 flex-1 basis-56 text-sm text-ink-soft">
        {label}
        <Input className="mt-1" defaultValue={query} name="q" type="search" />
      </label>
      {filter ? (
        <label className="text-sm text-ink-soft">
          {filter.label}
          <select className={`${inputClasses} mt-1`} defaultValue={filter.value} name={filter.name}>
            {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      ) : null}
      <button className={buttonClasses("secondary")} type="submit">{t.search}</button>
      {children}
    </form>
  );
}

export function paginate<T>(rows: T[], requested: string | undefined) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(requested ?? "1", 10) || 1));
  return { page, pages, rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
}

export async function Pager({ page, pages, params }: { page: number; pages: number; params: Record<string, string | undefined> }) {
  if (pages === 1) return null;
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.list;
  const href = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    query.set("page", String(target));
    return `?${query}`;
  };
  return (
    <nav aria-label={t.pages} className="mt-4 flex items-center justify-between gap-3 text-sm text-ink-muted">
      {page > 1 ? <Link className={buttonClasses("secondary")} href={href(page - 1)}>{t.previous}</Link> : <span />}
      <span>{fmt.fill(t.pageOf, { page: fmt.number(page), pages: fmt.number(pages) })}</span>
      {page < pages ? <Link className={buttonClasses("secondary")} href={href(page + 1)}>{t.next}</Link> : <span />}
    </nav>
  );
}

export const matches = (query: string | undefined, ...fields: (string | null | undefined)[]) =>
  !query?.trim() || fields.some((field) => field?.toLowerCase().includes(query.trim().toLowerCase()));
