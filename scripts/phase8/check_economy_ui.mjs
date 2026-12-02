/**
 * Phase 8 student economy UI regression checks.
 *
 * Local only. No database, network, wallet mutation, purchase or funding.
 * Run: node --experimental-strip-types scripts/phase8/check_economy_ui.mjs
 */
import fs from "node:fs";

import {
  formatEconomyNumber,
  getEconomyCopy,
} from "../../src/features/economy/economy-copy.ts";
import {
  collectionState,
  isRetryableLoadError,
  shopAvailabilityState,
  transactionSign,
  walletValueState,
} from "../../src/features/economy/economy-state.ts";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../../src/app/student/shop/page.tsx");
const loading = read("../../src/app/student/shop/loading.tsx");
const walletCard = read("../../src/features/economy/components/wallet-balance-card.tsx");
const inventory = read("../../src/features/economy/components/inventory-panel.tsx");
const history = read("../../src/features/economy/components/transaction-history-panel.tsx");

const en = getEconomyCopy("en");
const ar = getEconomyCopy("ar");

let pass = 0;
let fail = 0;

function test(name, fn) {
  try {
    fn();
    pass += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    fail += 1;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertIncludes(source, needle, label) {
  assert(source.includes(needle), `${label} missing ${needle}`);
}

test("wallet available state and formatting", () => {
  const state = walletValueState(240, false);
  assert(state.available === true && state.value === 240, "wallet should be available");
  assert(formatEconomyNumber(240, "en").includes("240"), "English wallet number");
  assert(formatEconomyNumber(240, "ar").length > 0, "Arabic wallet number");
});

test("wallet unavailable state for missing or failed balance", () => {
  assert(!walletValueState(null, false).available, "missing wallet must be unavailable");
  assert(!walletValueState(100, true).available, "wallet query error must be unavailable");
  assertIncludes(walletCard, "walletValueState", "wallet card");
  assertIncludes(walletCard, "walletUnavailableTitle", "wallet card error alert");
});

test("student shop has an empty catalogue state", () => {
  assertIncludes(page, "catalogue.length === 0", "shop empty branch");
  assertIncludes(page, "EmptyState", "shop empty component");
  assert("catalogueEmptyTitle" in en, "shop empty copy key");
});

test("student shop reads the membership-scoped status view", () => {
  assert(shopAvailabilityState(false, true) === "enabled", "enabled status");
  assert(shopAvailabilityState(false, false) === "disabled", "disabled status");
  assert(shopAvailabilityState(false, null) === "disabled", "missing setting defaults to disabled");
  assert(shopAvailabilityState(true, null) === "unavailable", "status query error");
  assertIncludes(page, 'from("classroom_shop_status")', "student status view");
  assertIncludes(page, 'shopState === "disabled"', "disabled UI branch");
  assertIncludes(page, 'shopState === "unavailable"', "unavailable UI branch");
  assertIncludes(page, "shopDisabledTitle", "disabled copy");
  assert(en.shopDisabledTitle !== ar.shopDisabledTitle, "disabled copy should differ by locale");
  assert(/[\u0600-\u06FF]/.test(ar.shopDisabledBody), "Arabic disabled copy must contain Arabic script");
});

test("retry is limited to recoverable loading failures", () => {
  assert(isRetryableLoadError({ code: null, message: "TypeError: fetch failed" }), "network failure should retry");
  assert(isRetryableLoadError({ code: null, message: "request timeout" }), "timeout should retry");
  assert(isRetryableLoadError({ code: "PGRST000", message: "connection failed" }), "connection failure should retry");
  assert(!isRetryableLoadError({ code: "42501", message: "permission denied" }), "permission failure must not retry");
  assert(!isRetryableLoadError({ code: "PGRST205", message: "table missing" }), "missing schema must not retry");
  assert(!isRetryableLoadError(null), "no error means no retry");
  assertIncludes(page, "walletRetryHref", "wallet retry wiring");
  assertIncludes(page, "inventoryRetryHref", "inventory retry wiring");
  assertIncludes(page, "historyRetryHref", "history retry wiring");
  assertIncludes(page, "shopHref", "pagination-preserving retry URL");
  assertIncludes(loading, 'role="status"', "loading status role");
  assertIncludes(history, "<time", "semantic transaction timestamp");
});

test("student inventory is read-only and has empty/error states", () => {
  assertIncludes(inventory, "collectionState", "inventory state helper");
  assertIncludes(inventory, 'state === "empty"', "inventory empty branch");
  assertIncludes(inventory, 'state === "error"', "inventory error branch");
  assert(!/\.from\(|\.insert\(|\.update\(|\.delete\(|\.rpc\(/.test(inventory), "inventory must not mutate data");
});

test("transaction history reads the student's own wallet ledger", () => {
  assertIncludes(page, 'from("wallet_transactions")', "wallet transaction query");
  assertIncludes(page, 'eq("student_id", user.id)', "transaction ownership filter");
  assertIncludes(history, "WalletTransactionRow", "transaction row type");
});

test("transaction history loading state is present", () => {
  assert(loading.includes("Skeleton"), "loading skeleton");
  assertIncludes(loading, "h-48", "history loading block");
});

test("transaction history empty state", () => {
  assert(collectionState(false, []) === "empty", "empty transaction list state");
  assertIncludes(history, 'state === "empty"', "history empty branch");
  assertIncludes(history, "historyEmptyTitle", "history empty copy");
});

test("transaction history query failure state", () => {
  assert(collectionState(true, null) === "error", "query failure state");
  assertIncludes(history, 'state === "error"', "history error branch");
  assertIncludes(history, "historyUnavailableTitle", "history failure copy");
});

test("English and Arabic economy copy is present and differentiated", () => {
  assert(en.historyTitle !== ar.historyTitle, "history title should differ by locale");
  assert(en.historyCredit !== ar.historyCredit, "credit label should differ by locale");
  assert(/[\u0600-\u06FF]/.test(ar.historyTitle), "Arabic copy must contain Arabic script");
  assert(en.historyEmptyBody.length > 0 && ar.historyEmptyBody.length > 0, "empty copy");
});

test("credit and debit presentation", () => {
  assert(transactionSign("credit") === "+", "credit uses plus sign");
  assert(transactionSign("debit") === "−", "debit uses minus sign");
  assertIncludes(history, "transactionSign(transaction.entry_type)", "history uses sign helper");
  assert(en.historyCredit === "Credit", "English credit label");
  assert(en.historyDebit === "Debit", "English debit label");
});

test("transaction history pagination is read-only", () => {
  assertIncludes(page, "HISTORY_PAGE_SIZE", "history page size");
  assertIncludes(page, ".range(", "history range query");
  assertIncludes(history, "hasOlder", "older-history link");
  assertIncludes(history, "/student/shop?page=", "pagination URL");
  assert(!history.includes(".insert(") && !history.includes(".update("), "pagination must not mutate");
});

test("wallet, inventory and history are scoped to the authenticated student", () => {
  assertIncludes(page, 'requireRole("student")', "student role guard");
  assertIncludes(page, 'from("student_wallets")', "wallet query");
  assertIncludes(page, 'from("student_inventory")', "inventory query");
  assertIncludes(page, 'from("wallet_transactions")', "history query");
  const ownershipFilters = page.match(/eq\("student_id", user\.id\)/g) ?? [];
  assert(ownershipFilters.length >= 3, "all student economy reads must filter by auth user");
});

test("student economy UI performs no purchases, awards or mutations", () => {
  assert(!page.includes("purchase_shop_item"), "shop must not call purchase RPC");
  assert(!page.includes("fund_event"), "shop must not fund wallets");
  assert(!page.includes("insert("), "shop must not insert");
  assert(!page.includes("update("), "shop must not update");
  assert(!page.includes("delete("), "shop must not delete");
  assert(!page.includes(".rpc("), "shop must not invoke RPCs");
});

console.log(`
PHASE 8 UI CHECKS: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
