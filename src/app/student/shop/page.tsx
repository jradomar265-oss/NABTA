import { Alert, Badge, Card, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import Link from "next/link";

import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { InventoryPanel, type InventoryRow } from "@/features/economy/components/inventory-panel";
import { TransactionHistoryPanel, type WalletTransactionRow } from "@/features/economy/components/transaction-history-panel";
import { WalletBalanceCard } from "@/features/economy/components/wallet-balance-card";
import { formatEconomyNumber, getEconomyCopy } from "@/features/economy/economy-copy";
import { isRetryableLoadError, shopAvailabilityState } from "@/features/economy/economy-state";

export const dynamic = "force-dynamic";

const HISTORY_PAGE_SIZE = 20;

type CatalogueItem = {
  id: string;
  code: string;
  title: string;
  description: string;
  kind: string;
  price_wallet_xp: number;
  asset_key: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type SearchParams = Promise<{ page?: string }>;

export default async function ShopPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("student");
  const params = await searchParams;
  const requestedPage = Number(params.page ?? "1");
  const historyPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const copy = getEconomyCopy("en");
  const locale = "en" as const;
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return (
      <section aria-labelledby="shop-title">
        <h1 className="s-title" id="shop-title">{copy.title}</h1>
        <Alert className="mt-5" tone="error" title={copy.catalogueUnavailableTitle}>
          {copy.catalogueUnavailableBody}
        </Alert>
      </section>
    );
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return (
      <section aria-labelledby="shop-title">
        <h1 className="s-title" id="shop-title">{copy.title}</h1>
        <Alert className="mt-5" tone="error" title={copy.walletUnavailableTitle}>
          {copy.walletUnavailableBody}
        </Alert>
      </section>
    );
  }

  const [
    { data: profileRow, error: profileError },
    { data: wallet, error: walletError },
    { data: catalogueRows, error: catalogueError },
    { data: shopStatus, error: shopStatusError },
    { data: inventoryRows, error: inventoryError },
    { data: transactionRows, error: transactionError },
  ] = await Promise.all([
    supabase.from("profiles").select("xp").eq("id", user.id).maybeSingle(),
    supabase.from("student_wallets").select("wallet_xp, updated_at").eq("student_id", user.id).maybeSingle(),
    supabase
      .from("student_shop_items")
      .select("id, code, title, description, kind, price_wallet_xp, asset_key, metadata, created_at")
      .order("created_at", { ascending: true }),
    supabase
      .from("classroom_shop_status")
      .select("classroom_id, shop_enabled")
      .eq("shop_enabled", true)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("student_inventory")
      .select("item_id, acquired_at")
      .eq("student_id", user.id)
      .order("acquired_at", { ascending: false }),
    supabase
      .from("wallet_transactions")
      .select("id, amount, entry_type, source_type, created_at")
      .eq("student_id", user.id)
      .order("created_at", { ascending: false })
      .range((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE),
  ]);

  const learningXp = profileError || profileRow?.xp == null ? null : Number(profileRow.xp);
  const walletXp = walletError || !wallet ? null : Number(wallet.wallet_xp);
  const catalogue = catalogueError ? null : ((catalogueRows ?? []) as CatalogueItem[]);
  const shopState = shopAvailabilityState(
    Boolean(shopStatusError),
    shopStatus ? Boolean(shopStatus.shop_enabled) : null,
  );
  const inventory = inventoryError || inventoryRows === null ? null : (inventoryRows as InventoryRow[]);
  const transactionPageRows = transactionError || transactionRows === null
    ? null
    : (transactionRows as WalletTransactionRow[]);
  const transactions = transactionPageRows === null
    ? null
    : transactionPageRows.slice(0, HISTORY_PAGE_SIZE);
  const hasOlderTransactions = transactionPageRows !== null
    && transactionPageRows.length > HISTORY_PAGE_SIZE;
  const shopHref = historyPage === 1 ? "/student/shop" : `/student/shop?page=${historyPage}`;
  const walletRetryHref = isRetryableLoadError(walletError) ? shopHref : undefined;
  const inventoryRetryHref = isRetryableLoadError(inventoryError) ? shopHref : undefined;
  const historyRetryHref = isRetryableLoadError(transactionError) ? shopHref : undefined;
  const catalogueRetryHref = isRetryableLoadError(catalogueError) ? shopHref : undefined;
  const statusRetryHref = isRetryableLoadError(shopStatusError) ? shopHref : undefined;

  return (
    <section aria-labelledby="shop-title">
      <header>
        <p className="t-micro text-brand-600">{copy.eyebrow}</p>
        <h1 className="s-title mt-1" id="shop-title">{copy.title}</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-6 text-ink-muted">{copy.intro}</p>
      </header>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <div className="space-y-4">
          <WalletBalanceCard copy={copy} learningXp={learningXp} locale={locale} retryHref={walletRetryHref} walletXp={walletXp} />

          <Card className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="t-micro text-brand-600">{copy.eyebrow}</p>
                <h2 className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">{copy.catalogueTitle}</h2>
                <p className="mt-1 text-[12.5px] leading-6 text-ink-muted">{copy.catalogueDescription}</p>
              </div>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800" aria-hidden="true">
                <Icon name="gift" size={20} />
              </span>
            </div>

            <div className="mt-4" aria-live="polite">
              {shopState === "unavailable" ? (
                <>
                  <Alert tone="error" title={copy.shopUnavailableTitle}>
                    {copy.shopUnavailableBody}
                  </Alert>
                  {statusRetryHref ? (
                    <Link
                      aria-label={copy.retryAriaLabel(copy.title)}
                      className="mt-2 inline-flex min-h-11 items-center text-[12px] font-bold text-brand-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                      href={statusRetryHref}
                    >
                      {copy.retryLabel}
                    </Link>
                  ) : null}
                </>
              ) : shopState === "disabled" ? (
                <EmptyState
                  icon="layers"
                  title={copy.shopDisabledTitle}
                  description={copy.shopDisabledBody}
                />
              ) : catalogue === null ? (
                <>
                  <Alert tone="error" title={copy.catalogueUnavailableTitle}>
                    {copy.catalogueUnavailableBody}
                  </Alert>
                  {catalogueRetryHref ? (
                    <Link
                      aria-label={copy.retryAriaLabel(copy.catalogueTitle)}
                      className="mt-2 inline-flex min-h-11 items-center text-[12px] font-bold text-brand-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                      href={catalogueRetryHref}
                    >
                      {copy.retryLabel}
                    </Link>
                  ) : null}
                </>
              ) : catalogue.length === 0 ? (
                <EmptyState
                  icon="gift"
                  title={copy.catalogueEmptyTitle}
                  description={copy.catalogueEmptyBody}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {catalogue.map((item) => (
                    <div className="rounded-lg border border-line bg-surface-muted p-4" key={item.id}>
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-extrabold text-ink">{item.title}</p>
                        <Badge tone="brand">{copy.kindLabel(item.kind)}</Badge>
                      </div>
                      <p className="mt-2 text-[12.5px] leading-6 text-ink-muted">{item.description}</p>
                      <p className="mt-3 text-[12px] font-bold text-forest-800">
                        {copy.priceLabel}: {formatEconomyNumber(item.price_wallet_xp, locale)} {copy.walletLabel}
                      </p>
                      <p className="mt-2 text-[11.5px] text-ink-muted">{copy.purchasesDeferred}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        <InventoryPanel copy={copy} error={inventory === null} items={inventory} retryHref={inventoryRetryHref} />
      </div>

      <TransactionHistoryPanel
        copy={copy}
        error={transactions === null}
        hasOlder={hasOlderTransactions}
        locale={locale}
        page={historyPage}
        retryHref={historyRetryHref}
        transactions={transactions}
      />
    </section>
  );
}
