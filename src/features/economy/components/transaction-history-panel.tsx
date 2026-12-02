import Link from "next/link";

import { Alert, Badge, Card, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";

import type { EconomyCopy, EconomyLocale } from "@/features/economy/economy-copy";
import { formatEconomyNumber } from "@/features/economy/economy-copy";
import { collectionState, transactionSign } from "@/features/economy/economy-state";

export type WalletTransactionRow = {
  id: string;
  amount: number;
  entry_type: "credit" | "debit";
  source_type: string;
  created_at: string;
};

export function TransactionHistoryPanel({
  copy,
  error,
  hasOlder,
  locale,
  page,
  retryHref,
  transactions,
}: {
  copy: EconomyCopy;
  error: boolean;
  hasOlder: boolean;
  locale: EconomyLocale;
  page: number;
  retryHref?: string;
  transactions: WalletTransactionRow[] | null;
}) {
  const state = collectionState(error, transactions);
  const rows = transactions ?? [];
  const formatter = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <Card className="mt-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="t-micro text-brand-600">{copy.eyebrow}</p>
          <h2 className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">{copy.historyTitle}</h2>
          <p className="mt-1 text-[12.5px] leading-6 text-ink-muted">{copy.historyDescription}</p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800" aria-hidden="true">
          <Icon name="progress" size={20} />
        </span>
      </div>

      <div className="mt-4" aria-live="polite">
        {state === "error" ? (
          <>
            <Alert tone="error" title={copy.historyUnavailableTitle}>
              {copy.historyUnavailableBody}
            </Alert>
            {retryHref ? (
              <Link
                aria-label={copy.retryAriaLabel(copy.historyTitle)}
                className="mt-2 inline-flex min-h-11 items-center text-[12px] font-bold text-brand-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                href={retryHref}
              >
                {copy.retryLabel}
              </Link>
            ) : null}
          </>
        ) : state === "empty" ? (
          <EmptyState icon="progress" title={copy.historyEmptyTitle} description={copy.historyEmptyBody} />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {rows.map((transaction) => (
                <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={transaction.id}>
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-muted text-forest-800">
                      <Icon name={transaction.entry_type === "credit" ? "gift" : "layers"} size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{copy.sourceLabel(transaction.source_type)}</p>
                      <time className="mt-0.5 block text-[11.5px] text-ink-muted" dateTime={transaction.created_at}>
                        {formatter.format(new Date(transaction.created_at))}
                      </time>
                    </div>
                  </div>
                  <div className="text-end">
                    <p className="text-sm font-extrabold text-ink">
                      {transactionSign(transaction.entry_type)}
                      {formatEconomyNumber(transaction.amount, locale)}
                    </p>
                    <Badge tone={transaction.entry_type === "credit" ? "lime" : "neutral"}>
                      {transaction.entry_type === "credit" ? copy.historyCredit : copy.historyDebit}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
            {page > 1 || hasOlder ? (
              <nav aria-label={copy.historyPageLabel(page)} className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
                {page > 1 ? (
                  <Link
                    className="text-[12px] font-bold text-brand-700 hover:underline"
                    href={page === 2 ? "/student/shop" : `/student/shop?page=${page - 1}`}
                  >
                    {copy.historyNewer}
                  </Link>
                ) : <span />}
                <span className="text-[11.5px] font-semibold text-ink-muted">{copy.historyPageLabel(page)}</span>
                {hasOlder ? (
                  <Link
                    className="text-[12px] font-bold text-brand-700 hover:underline"
                    href={`/student/shop?page=${page + 1}`}
                  >
                    {copy.historyOlder}
                  </Link>
                ) : <span />}
              </nav>
            ) : null}
          </>
        )}
      </div>

      {state !== "ready" && page > 1 ? (
        <nav aria-label={copy.historyPageLabel(page)} className="mt-3 border-t border-line pt-3">
          <Link
            className="text-[12px] font-bold text-brand-700 hover:underline"
            href={page === 2 ? "/student/shop" : `/student/shop?page=${page - 1}`}
          >
            {copy.historyNewer}
          </Link>
        </nav>
      ) : null}
    </Card>
  );
}
