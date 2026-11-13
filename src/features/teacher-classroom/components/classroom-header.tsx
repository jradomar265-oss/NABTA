import Link from "next/link";

import { Icon } from "@/components/ui/icon";

import { CopyJoinCode } from "./copy-join-code";

/** Classroom identity and the handful of facts a teacher needs before acting. */
export function ClassroomHeader({
  classroomId,
  gradeLevel,
  joinCode,
  lessonCount,
  name,
  studentCount,
  subject,
}: {
  classroomId: string;
  gradeLevel: number | null;
  joinCode: string;
  lessonCount: number;
  name: string;
  studentCount: number;
  subject: string | null;
}) {
  const meta = [gradeLevel ? "Grade " + gradeLevel : null, subject].filter(Boolean).join(" · ");

  return (
    <header>
      <Link className="press inline-flex min-h-11 items-center gap-1.5 text-[12px] font-bold text-plant-700" href="/teacher">
        <Icon name="arrow-left" size={16} />
        Back to studio
      </Link>

      <p className="t-micro mt-5 text-plant-600">Classroom</p>
      <h1 className="mt-3 text-balance text-[30px] font-extrabold leading-[1.06] tracking-[-0.03em] text-ink sm:text-[36px]">
        {name}
      </h1>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-ink-muted">
        {meta ? <span className="font-semibold text-ink-soft">{meta}</span> : null}

        <span className="inline-flex items-center gap-2">
          <span className="text-ink-muted">Join code</span>
          <code className="rounded-md bg-mint-50 px-2 py-1 text-[12px] font-extrabold tracking-[0.14em] text-forest-800">
            {joinCode}
          </code>
          <CopyJoinCode value={joinCode} />
        </span>

        <span>
          {studentCount} student{studentCount === 1 ? "" : "s"}
        </span>
        <span>
          {lessonCount} assigned lesson{lessonCount === 1 ? "" : "s"}
        </span>

        <Link
          className="press inline-flex min-h-11 items-center gap-1 font-bold text-plant-700 hover:text-plant-800"
          href={"/teacher/analytics?classroom=" + classroomId}
        >
          Open analytics
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
    </header>
  );
}
