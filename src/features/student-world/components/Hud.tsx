import { BrandMark } from "@/components/brand/nabta-logo";
import { useI18n, useMessages } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { studentPath } from "@/i18n/messages/student-path";

type LevelProgress = { current: number; needed: number };

/**
 * In-world HUD.
 *
 * Extracted from StudentWorld unchanged so screen composition can evolve without
 * touching canvas or camera code. Panels use safe-area insets: on a notched phone the
 * identity panel must clear the notch, and the reference puts it flush to the corner.
 */
export function WorldHud({
  displayName,
  level,
  xp,
  levelProgress,
  completed,
  total,
}: {
  displayName: string;
  level: number;
  xp: number;
  levelProgress: LevelProgress;
  completed: number;
  total: number;
}) {
  const { m, fmt } = useI18n(studentPath);
  const { brandName } = useMessages(common);
  const t = m.hud;
  const percent = levelProgress.needed > 0 ? Math.round((levelProgress.current / levelProgress.needed) * 100) : 0;

  return (
    <>
      {/* Identity: safe-area aware, at the top reading-start corner. */}
      <div
        className="pointer-events-none absolute start-3 rounded-xl border-2 border-[#6d8578] bg-[#22343a]/95 px-3 py-2 text-white shadow-lg sm:start-4"
        style={{ top: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
      >
        <div className="flex items-center gap-3">
          <BrandMark size={36} />
          <div>
            <p className="text-sm font-semibold">{brandName}</p>
            <p className="text-xs text-[#cfe3d2]">
              {fmt.fill(t.identity, { name: displayName, level: fmt.number(level) })}
            </p>
            <span
              aria-label={fmt.fill(t.levelProgress, { percent: fmt.percentValue(percent) })}
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={percent}
              className="mt-1 block h-2 w-28 overflow-hidden rounded-full bg-mint-100"
              role="progressbar"
            >
              <span className="block h-full rounded-full bg-[#91d956]" style={{ width: `${percent}%` }} />
            </span>
            <p className="mt-0.5 text-xs text-[#b9d3bd]">{fmt.fill(t.xp, { xp: fmt.number(xp) })}</p>
          </div>
        </div>
      </div>

      {/* Progress summary: top reading-end corner, mirroring the reference's currency slot. */}
      <div
        className="absolute end-3 flex items-center gap-2 sm:end-4"
        style={{ top: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
      >
        <span className="rounded-xl border-2 border-[#6d8578] bg-[#22343a]/95 px-3 py-2 text-xs font-semibold text-white">
          {fmt.fill(t.completed, { done: fmt.number(completed), total: fmt.number(total) })}
        </span>
      </div>
    </>
  );
}
