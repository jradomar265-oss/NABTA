import { BrandMark } from "@/components/brand/nabta-logo";
import { common } from "@/i18n/messages/common";
import { getMessages } from "@/i18n/server";

export default async function Loading() {
  const c = await getMessages(common);
  return (
    <div aria-busy="true" aria-live="polite" className="grid min-h-screen place-items-center bg-canvas px-6 text-center">
      <div>
        <BrandMark className="mx-auto" size={56} />
        <p className="mt-4 text-sm font-semibold text-ink-muted">{c.brandName}</p>
        <span className="sr-only">{c.states.loading}</span>
      </div>
    </div>
  );
}
