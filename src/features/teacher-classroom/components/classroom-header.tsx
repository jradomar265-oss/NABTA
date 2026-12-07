import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";

const ACTION = "press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50";

/** Classroom identity, and the two places a teacher goes from here. */
export async function ClassroomHeader({
  classroomId,
  gradeLevel,
  leads,
  name,
  subject,
}: {
  classroomId: string;
  gradeLevel: number | null;
  /** Only the lead teacher runs competitions. */
  leads: boolean;
  name: string;
  subject: string | null;
}) {
  const { m, fmt } = await getI18n(teacherClassroom);
  const t = m.header;
  const meta = [gradeLevel ? fmt.fill(t.grade, { grade: fmt.number(gradeLevel) }) : null, subject].filter(Boolean).join(fmt.locale === "ar" ? "، " : ", ");

  return (
    <header>
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href="/teacher">
        <Icon name="arrow-left" size={16} />
        {t.overview}
      </Link>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-balance text-3xl font-medium leading-tight text-ink sm:text-4xl" dir="auto">{name}</h1>
          {meta ? <p className="mt-1 text-base text-ink-muted">{meta}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={ACTION} href={`/teacher/classrooms/${classroomId}/mastery`}>{t.masteryMap}</Link>
          <Link className={ACTION} href={`/teacher/classrooms/${classroomId}/plans`}>{t.plans}</Link>
          <Link className={ACTION} href={"/teacher/analytics?classroom=" + classroomId}>{t.analytics}</Link>
          {leads ? <Link className={ACTION} href={`/teacher/classrooms/${classroomId}/competitions`}>{t.competitions}</Link> : null}
        </div>
      </div>
    </header>
  );
}
