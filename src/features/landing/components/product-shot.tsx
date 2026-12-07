import Image from "next/image";

import { siteLandingSections } from "@/i18n/messages/site-landing-sections";
import { getMessages } from "@/i18n/server";

/**
 * A real product screen in a browser frame: the NABTA study companion card,
 * captured at 2x from the running app. No illustrative or fabricated UI is used.
 */
export async function ProductShot({ priority = false }: { priority?: boolean }) {
  const m = await getMessages(siteLandingSections);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-lift)]">
      <div
        aria-hidden="true"
        className="flex items-center gap-1.5 border-b border-line bg-surface-muted px-3.5 py-2.5"
      >
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="size-2.5 rounded-full bg-line-strong" />
      </div>
      <Image
        alt={m.productShotAlt}
        className="h-auto w-full"
        height={402}
        priority={priority}
        sizes="(max-width: 1024px) 100vw, 1088px"
        src="/landing/student-companion-card.png"
        width={1006}
      />
    </div>
  );
}
