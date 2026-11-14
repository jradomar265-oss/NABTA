import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import type { QuestStatus } from "@/features/student-world/types";

const AVATARS: Record<string, string> = { sprout: "🌱", sun: "☀️", leaf: "🍃" };

export function Avatar({ avatarKey, name, size = 44 }: { avatarKey: string; name: string; size?: number }) {
  return (
    <span aria-label={name + "'s marker"} className="grid shrink-0 place-items-center rounded-full bg-lime-soft ring-2 ring-white" role="img" style={{ width: size, height: size, fontSize: size * 0.48 }}>
      {AVATARS[avatarKey] ?? AVATARS.sprout}
    </span>
  );
}

export const STATUS_META: Record<QuestStatus, { label: string; icon: IconName; tint: string }> = {
  available: { label: "Ready to study", icon: "play", tint: "bg-lime-soft text-forest" },
  studied: { label: "Studied", icon: "book", tint: "bg-sky text-forest" },
  completed: { label: "Challenge completed", icon: "check", tint: "bg-lavender text-forest" },
  locked: { label: "Locked", icon: "lock", tint: "bg-mint text-muted" },
  waiting: { label: "Waiting for your teacher", icon: "lock", tint: "bg-mint text-muted" },
};

export function PageBar({ title, back, trailing }: { title: string; back?: string; trailing?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-3">
      {back ? <Link aria-label="Back" className="nb-icon-btn" href={back}><Icon name="chevron-left" /></Link> : <span />}
      <h1 className="truncate text-center text-base font-bold">{title}</h1>
      {trailing ?? <span />}
    </div>
  );
}

export function Notice({ kind, children }: { kind: "error" | "info"; children: React.ReactNode }) {
  return kind === "error"
    ? <p className="mt-4 rounded-2xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{children}</p>
    : <p className="mt-4 rounded-2xl bg-lime-soft px-4 py-3 text-sm font-semibold text-forest" role="status">{children}</p>;
}