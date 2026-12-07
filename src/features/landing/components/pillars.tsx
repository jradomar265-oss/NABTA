import { Icon } from "@/components/ui/icon";
import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getMessages } from "@/i18n/server";

export async function Pillars() {
  const t = (await getMessages(siteLandingSections)).pillars;
  const PILLARS = [
    { icon: "path" as const, ...t.path },
    { icon: "check" as const, ...t.checked },
    { icon: "progress" as const, ...t.evidence },
  ];
  return (
    <section aria-label={t.label} className="border-y border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[75rem] gap-4 px-5 py-6 sm:px-10 lg:grid-cols-3 lg:gap-10">
        {PILLARS.map((pillar) => (
          <div className="flex items-start gap-3" key={pillar.icon}>
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-plant-50 text-plant-700">
              <Icon name={pillar.icon} size={20} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-ink">{pillar.title}</h2>
              <p className="mt-1 text-sm leading-6 text-ink-muted">{pillar.body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
