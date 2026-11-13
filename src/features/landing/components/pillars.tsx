import { Icon } from "@/components/ui/icon";

const PILLARS = [
  {
    icon: "path" as const,
    title: "One path, bottom-up",
    body: "Completed lessons stay on your path. Your next step becomes available when the required learning work is complete.",
  },
  {
    icon: "check" as const,
    title: "Checked, not assumed",
    body: "Published lesson challenges are graded when students submit them.",
  },
  {
    icon: "progress" as const,
    title: "Evidence teachers can read",
    body: "Accuracy per objective, with sample sizes — and an explicit “insufficient evidence” state instead of a guess.",
  },
];

export function Pillars() {
  return (
    <section aria-label="What NABTA is" className="border-y border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[75rem] gap-4 px-5 py-6 sm:px-10 lg:grid-cols-3 lg:gap-10">
        {PILLARS.map((pillar) => (
          <div className="flex items-start gap-3" key={pillar.title}>
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-plant-50 text-plant-700">
              <Icon name={pillar.icon} size={20} />
            </span>
            <div>
              <h2 className="text-[15px] font-bold tracking-[-0.01em] text-ink">{pillar.title}</h2>
              <p className="mt-1 text-[13px] leading-6 text-ink-muted">{pillar.body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
