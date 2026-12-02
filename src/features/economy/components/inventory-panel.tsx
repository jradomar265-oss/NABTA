import { Alert, Badge, Card, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import Link from "next/link";

import type { EconomyCopy } from "@/features/economy/economy-copy";
import { collectionState } from "@/features/economy/economy-state";

export type InventoryRow = {
  item_id: string;
  acquired_at: string;
};

export function InventoryPanel({
  copy,
  error,
  items,
  retryHref,
}: {
  copy: EconomyCopy;
  error: boolean;
  items: InventoryRow[] | null;
  retryHref?: string;
}) {
  const state = collectionState(error, items);

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="t-micro text-brand-600">{copy.eyebrow}</p>
          <h2 className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">{copy.inventoryTitle}</h2>
          <p className="mt-1 text-[12.5px] leading-6 text-ink-muted">{copy.inventoryDescription}</p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800" aria-hidden="true">
          <Icon name="layers" size={20} />
        </span>
      </div>

      <div className="mt-4">
        {state === "error" ? (
          <>
            <Alert tone="error" title={copy.inventoryUnavailableTitle}>
              {copy.inventoryUnavailableBody}
            </Alert>
            {retryHref ? (
              <Link
                aria-label={copy.retryAriaLabel(copy.inventoryTitle)}
                className="mt-2 inline-flex min-h-11 items-center text-[12px] font-bold text-brand-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                href={retryHref}
              >
                {copy.retryLabel}
              </Link>
            ) : null}
          </>
        ) : state === "empty" ? (
          <EmptyState icon="layers" title={copy.inventoryEmptyTitle} description={copy.inventoryEmptyBody} />
        ) : (
          <div className="rounded-lg border border-line bg-surface-muted p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="lime">{copy.ownedCount(items?.length ?? 0)}</Badge>
              <span className="text-[12px] text-ink-muted">{copy.inventoryDeferred}</span>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
