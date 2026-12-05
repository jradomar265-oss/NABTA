import Link from "next/link";

import { Icon } from "@/components/ui/icon";

const ACTION = "press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50";

/** Classroom identity, and the two places a teacher goes from here. */
export function ClassroomHeader({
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
  const meta = [gradeLevel ? "Grade " + gradeLevel : null, subject].filter(Boolean).join(", ");

  return (
    <header>
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href="/teacher">
        <Icon name="arrow-left" size={16} />
        Overview
      </Link>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-balance text-3xl font-medium leading-tight text-ink sm:text-4xl">{name}</h1>
          {meta ? <p className="mt-1 text-base text-ink-muted">{meta}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={ACTION} href={`/teacher/classrooms/${classroomId}/mastery`}>Mastery map</Link>
          <Link className={ACTION} href={`/teacher/classrooms/${classroomId}/plans`}>Individual plans</Link>
          <Link className={ACTION} href={"/teacher/analytics?classroom=" + classroomId}>Analytics</Link>
          {leads ? <Link className={ACTION} href={`/teacher/classrooms/${classroomId}/competitions`}>Competitions</Link> : null}
        </div>
      </div>
    </header>
  );
}
