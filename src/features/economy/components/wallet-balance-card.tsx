import { Alert, Card } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import Link from "next/link";

import { type EconomyCopy, type EconomyLocale, formatEconomyNumber } from "@/features/economy/economy-copy";
import { walletValueState } from "@/features/economy/economy-state";

export function WalletBalanceCard({
  copy,
  learningXp,
  locale,
  retryHref,
  walletXp,
}: {
  copy: EconomyCopy;
  learningXp: number | null;
  locale: EconomyLocale;
  retryHref?: string;
  walletXp: number | null;
}) {
  const wallet = walletValueState(walletXp, false);
  const walletAvailable = wallet.available;

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        <div className="bg-forest-800 p-5 text-white sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="t-micro text-lime-400">{copy.walletLabel}</p>
              <p className="mt-2 text-[38px] font-extrabold leading-none tracking-[-0.04em] sm:text-[44px]">
                {walletAvailable ? formatEconomyNumber(wallet.value ?? 0, locale) : copy.unavailableValue}
              </p>
              <p className="mt-2 text-[12.5px] font-medium text-mint-200">{copy.walletHint}</p>
            </div>
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-lime-400" aria-hidden="true">
              <Icon name="gift" size={24} />
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4 sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">{copy.learningLabel}</p>
            <p className="mt-1 text-xl font-extrabold text-ink">
              {learningXp === null ? copy.unavailableValue : formatEconomyNumber(learningXp, locale)}
            </p>
            <p className="mt-1 text-[11.5px] leading-5 text-ink-muted">
              {learningXp === null ? copy.learningUnavailable : copy.learningHint}
            </p>
          </div>
          <div className="px-5 py-4 sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">{copy.walletLabel}</p>
            <p className="mt-1 text-xl font-extrabold text-ink">
              {walletAvailable ? formatEconomyNumber(wallet.value ?? 0, locale) : copy.unavailableValue}
            </p>
            <p className="mt-1 text-[11.5px] leading-5 text-ink-muted">{copy.walletHint}</p>
          </div>
        </div>
      </Card>

      {walletAvailable ? null : (
        <>
          <Alert tone="error" title={copy.walletUnavailableTitle}>
            {copy.walletUnavailableBody}
          </Alert>
          {retryHref ? (
            <Link
              aria-label={copy.retryAriaLabel(copy.walletLabel)}
              className="inline-flex min-h-11 items-center text-[12px] font-bold text-brand-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              href={retryHref}
            >
              {copy.retryLabel}
            </Link>
          ) : null}
        </>
      )}
    </div>
  );
}
