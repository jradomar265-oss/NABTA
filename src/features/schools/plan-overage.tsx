import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { schoolOverview } from "@/i18n/messages/school-overview";
import { getI18n } from "@/i18n/server";
import { findPlan } from "@/lib/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * A school above its plan's limits (migration 066), usually after a downgrade made in Paddle.
 * Nothing is removed automatically; the school chooses what to archive or end.
 */
type PlanStatus = {
  plan: string;
  max_teachers: number;
  teachers: number;
  max_classes: number;
  classes: number;
  max_students_per_class: number;
  classes_over_students: number;
  max_teachers_per_class: number;
  classes_over_teachers: number;
  over: boolean;
  over_limit_since: string | null;
  restricted_from: string | null;
  /** Decided by the database clock: the grace period is over. */
  restricted: boolean;
};

/** For school Owners and Admins, on every school portal page. */
export async function PlanOverageNotice({ schoolId }: { schoolId: string }) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("school_plan_status", { p_school_id: schoolId });
  const s = (data as PlanStatus[] | null)?.[0];
  if (!s?.over) return null;

  const { m, fmt } = await getI18n(schoolOverview);
  const t = m.overage;
  const name = findPlan(s.plan)?.name ?? s.plan;
  const over: string[] = [];
  if (s.teachers > s.max_teachers) over.push(fmt.plural(t.teachers, s.teachers, { max: fmt.number(s.max_teachers) }));
  if (s.classes > s.max_classes) over.push(fmt.plural(t.classes, s.classes, { max: fmt.number(s.max_classes) }));
  if (s.classes_over_students > 0) over.push(fmt.plural(t.studentsPerClass, s.classes_over_students, { max: fmt.number(s.max_students_per_class) }));
  if (s.classes_over_teachers > 0) over.push(fmt.plural(t.teachersPerClass, s.classes_over_teachers, { max: fmt.number(s.max_teachers_per_class) }));
  const started = s.restricted;
  const link = (page: string) => `/school/${page}?school=${schoolId}`;
  const pages = ["classes", "teachers", "subscription"] as const;

  return (
    <section aria-labelledby="plan-overage" className="rounded-xl border border-gold-500 bg-gold-50 p-5 sm:p-6" role="alert">
      <h2 className="text-lg font-semibold text-ink" id="plan-overage">{fmt.fill(t.heading, { plan: name })}</h2>
      <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink">
        {over.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="mt-3 text-sm text-ink">
        {started
          ? fmt.fill(t.since, { date: fmt.date(s.restricted_from!), stopped: t.stopped })
          : fmt.fill(t.from, { date: s.restricted_from ? fmt.date(s.restricted_from) : t.graceEnd, stopped: t.stopped })}
        {" "}{t.kept}
      </p>
      <p className="mt-2 text-sm text-ink-soft">{t.fix}</p>
      <div className="mt-3 flex flex-wrap gap-x-6">
        {pages.map((page) => (
          <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-plant-700 hover:underline" href={link(page)} key={page}>
            {t.links[page]}<Icon name="arrow-right" size={16} />
          </Link>
        ))}
      </div>
    </section>
  );
}

/** For teachers: why new work in a school class is refused. Shown only once the restriction applies. */
export async function TeacherRestrictionNotice() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("my_school_restrictions");
  // The function returns only schools whose grace period is already over.
  const rows = (data ?? []) as { school_id: string; school_name: string; restricted_from: string }[];
  if (!rows.length) return null;
  const { m, fmt } = await getI18n(schoolOverview);
  const t = m.overage;
  return (
    <section aria-labelledby="school-restricted" className="rounded-xl border border-gold-500 bg-gold-50 p-5" role="alert">
      <h2 className="font-semibold text-ink" id="school-restricted">
        {fmt.plural(t.teacherHeading, rows.length, { names: rows.map((row) => row.school_name).join(m.nameSeparator) })}
      </h2>
      <p className="mt-1 text-sm text-ink">{fmt.fill(t.teacherBody, { stopped: t.stopped })}</p>
    </section>
  );
}
