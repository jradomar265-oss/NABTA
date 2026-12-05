"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS: { path: string; label: string; manage?: boolean; also?: string }[] = [
  { path: "/teacher/school", label: "Overview" },
  { path: "/teacher/school/teachers", label: "Teachers" },
  { path: "/teacher/school/students", label: "Students", also: "/teacher/school/invitations" },
  { path: "/teacher/school/classes", label: "Classes" },
  { path: "/teacher/school/assignments", label: "Assignments" },
  { path: "/teacher/school/analytics", label: "Analytics", manage: true },
  { path: "/teacher/school/axis", label: "Axis", manage: true },
  { path: "/teacher/school/reports", label: "Reports" },
  { path: "/teacher/school/subscription", label: "Subscription", manage: true },
  { path: "/teacher/school/settings", label: "Settings", manage: true, also: "/teacher/school/audit" },
];
export function SchoolNav({ schoolId, canManage }: { schoolId: string; canManage: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="School" className="flex flex-wrap gap-x-1 border-b border-line">
      {ITEMS.filter((item) => canManage || !item.manage).map((item) => {
        const active = item.path === "/teacher/school" ? pathname === item.path : pathname.startsWith(item.path) || Boolean(item.also && pathname.startsWith(item.also));
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "-mb-px inline-flex min-h-12 shrink-0 items-center border-b-3 border-plant-600 px-3 text-sm font-semibold text-ink"
                : "-mb-px inline-flex min-h-12 shrink-0 items-center border-b-3 border-transparent px-3 text-sm text-ink-muted hover:text-ink"
            }
            href={`${item.path}?school=${encodeURIComponent(schoolId)}`}
            key={item.path}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
