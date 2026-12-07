import { Skeleton } from "@/components/ui";

import { getEconomyCopy } from "@/features/economy/economy-copy";
import { getLocale } from "@/i18n/server";

export default async function ShopLoading() {
  const copy = getEconomyCopy(await getLocale());

  return (
    <div aria-busy="true" aria-live="polite" className="space-y-5" role="status">
      <div className="space-y-2">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <div className="space-y-4">
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
      <Skeleton className="mt-4 h-48 w-full rounded-xl" />
      <span className="sr-only">{copy.loadingLabel}</span>
    </div>
  );
}
