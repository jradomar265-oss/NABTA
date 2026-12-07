import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import type { QuestStatus } from "@/features/student-world/types";
import { getI18n } from "@/i18n/server";
import { studentPath } from "@/i18n/messages/student-path";

const AVATARS: Record<string, string> = { sprout: "🌱", sun: "☀️", leaf: "🍃" };

export async function Avatar({ avatarKey, name, size = 44 }: { avatarKey: string; name: string; size?: number }) {
  const { m, fmt } = await getI18n(studentPath);
  return (
    <span aria-label={fmt.fill(m.ui.marker, { name })} className="grid shrink-0 place-items-center rounded-full bg-lime-100 ring-2 ring-white" role="img" style={{ width: size, height: size, fontSize: size * 0.48 }}>
      {AVATARS[avatarKey] ?? AVATARS.sprout}
    </span>
  );
}

/** Icon and tint per status. The label is `m.ui.status[status]` in the studentPath catalogue. */
export const STATUS_META: Record<QuestStatus, { icon: IconName; tint: string }> = {
  available: { icon: "play", tint: "bg-lime-100 text-forest-700" },
  studied: { icon: "book", tint: "bg-turquoise-50 text-forest-700" },
  completed: { icon: "check", tint: "bg-gold-100 text-forest-700" },
  locked: { icon: "lock", tint: "bg-mint-100 text-ink-muted" },
  waiting: { icon: "lock", tint: "bg-mint-100 text-ink-muted" },
};

export async function PageBar({ title, back, trailing }: { title: string; back?: string; trailing?: React.ReactNode }) {
  const { m } = await getI18n(studentPath);
  return (
    <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-3">
      {/* data-dir lets the shared RTL rule mirror this back chevron. */}
      {back ? <Link aria-label={m.ui.back} className="nb-icon-btn" href={back}><Icon data-dir="" name="chevron-left" /></Link> : <span />}
      <h1 className="truncate text-center text-base font-semibold">{title}</h1>
      {trailing ?? <span />}
    </div>
  );
}

export function Notice({ kind, children }: { kind: "error" | "info"; children: React.ReactNode }) {
  return kind === "error"
    ? <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{children}</p>
    : <p className="mt-4 rounded-xl bg-lime-100 px-4 py-3 text-sm font-semibold text-forest-700" role="status">{children}</p>;
}
