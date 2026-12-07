import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { teacherStudioGettingStarted } from "@/i18n/messages/teacher-studio-getting-started";

export type StartStep = { label: string; done: boolean; href: string };

/**
 * A setup checklist (teacher home, school overview). Every tick comes from data that already exists;
 * nothing is stored. It hides itself once every step is done.
 */
export async function GettingStarted({ steps, title, guide, note }: { steps: StartStep[]; title?: string; guide?: { href: string; label: string }; note?: string }) {
  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;
  const { m, fmt } = await getI18n(teacherStudioGettingStarted);
  const heading = title ?? m.title;
  const link = guide ?? { href: "/help#teachers", label: m.guide };
  const next = steps.findIndex((step) => !step.done);

  return (
    <section aria-labelledby="start-title" className="mt-4 rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink" id="start-title">{heading}</h2>
        <span className="text-sm text-ink-muted">{fmt.fill(m.progress, { done: fmt.number(done), total: fmt.number(steps.length) })}</span>
      </div>
      <ol className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((step, index) => (
          <li className="border-t border-line" key={step.label}>
            <a
              aria-current={index === next ? "step" : undefined}
              className={cx("flex min-h-12 items-center gap-3 py-2 text-sm", step.done ? "text-ink-muted" : index === next ? "font-semibold text-plant-700" : "text-ink")}
              href={step.href}
            >
              <span aria-hidden="true" className={cx("grid size-6 shrink-0 place-items-center rounded-full border", step.done ? "border-plant-600 bg-plant-600 text-white" : "border-line-strong text-ink-muted")}>
                {step.done ? <Icon name="check" size={16} /> : <span className="text-xs tabular-nums">{fmt.number(index + 1)}</span>}
              </span>
              <span>{step.label}<span className="sr-only">{step.done ? m.done : m.notDone}</span></span>
            </a>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-ink-muted">
        {note ? `${note} ` : ""}
        {fmt.rich(m.needMore, { link: (chunk) => <a className="font-medium text-plant-700 underline underline-offset-4" href={link.href}>{chunk}</a> }, { label: link.label })}
      </p>
    </section>
  );
}
