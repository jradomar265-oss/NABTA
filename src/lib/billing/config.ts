import type { BillingPeriod, PlanId } from "@/lib/plans";

/**
 * Paddle configuration, server-only. NABTA runs Paddle in Sandbox only: a live key,
 * a live client token or any PADDLE_ENV other than "sandbox" makes billing
 * "not configured", so no real charge can be created by mistake.
 */
export type PaddleConfig = {
  apiBase: string;
  apiKey: string;
  webhookSecret: string;
  clientToken: string;
  prices: Record<`${PlanId}_${BillingPeriod}`, string>;
};

const PRICE_ENV = {
  core_monthly: "PADDLE_PRICE_CORE_MONTHLY",
  core_annual: "PADDLE_PRICE_CORE_ANNUAL",
  growth_monthly: "PADDLE_PRICE_GROWTH_MONTHLY",
  growth_annual: "PADDLE_PRICE_GROWTH_ANNUAL",
  scale_monthly: "PADDLE_PRICE_SCALE_MONTHLY",
  scale_annual: "PADDLE_PRICE_SCALE_ANNUAL",
} as const;

export type ConfigProblem = { ok: false; missing: string[]; reason: string };

export function readPaddleConfig(): { ok: true; config: PaddleConfig } | ConfigProblem {
  if (typeof window !== "undefined") throw new Error("Paddle configuration is server-only.");
  const env = (name: string) => (process.env[name] ?? "").trim();

  if (env("PADDLE_ENV") !== "sandbox") {
    return { ok: false, missing: ["PADDLE_ENV"], reason: "Billing runs in Paddle Sandbox only. Set PADDLE_ENV=sandbox." }; // i18n-ignore: setup message for operators and scripts, not shown in the app
  }
  const names = ["PADDLE_API_KEY", "PADDLE_WEBHOOK_SECRET", "NEXT_PUBLIC_PADDLE_CLIENT_TOKEN", ...Object.values(PRICE_ENV)];
  const missing = names.filter((name) => !env(name));
  if (missing.length) return { ok: false, missing, reason: "Some Paddle Sandbox values are not set." }; // i18n-ignore: setup message for operators and scripts, not shown in the app

  // Refuse live credentials even if PADDLE_ENV says sandbox.
  if (!env("PADDLE_API_KEY").startsWith("pdl_sdbx_")) {
    return { ok: false, missing: ["PADDLE_API_KEY"], reason: "PADDLE_API_KEY is not a Sandbox key (pdl_sdbx_...)." }; // i18n-ignore: setup message for operators and scripts, not shown in the app
  }
  if (!env("NEXT_PUBLIC_PADDLE_CLIENT_TOKEN").startsWith("test_")) {
    return { ok: false, missing: ["NEXT_PUBLIC_PADDLE_CLIENT_TOKEN"], reason: "The client token is not a Sandbox token (test_...)." }; // i18n-ignore: setup message for operators and scripts, not shown in the app
  }
  const badPrice = Object.values(PRICE_ENV).filter((name) => !/^pri_[a-z0-9]+$/.test(env(name)));
  if (badPrice.length) return { ok: false, missing: badPrice, reason: "Price IDs must look like pri_..." }; // i18n-ignore: setup message for operators and scripts, not shown in the app

  const prices = Object.fromEntries(Object.entries(PRICE_ENV).map(([key, name]) => [key, env(name)])) as PaddleConfig["prices"];
  if (new Set(Object.values(prices)).size !== 6) {
    return { ok: false, missing: Object.values(PRICE_ENV), reason: "Each plan and period needs its own price ID." }; // i18n-ignore: setup message for operators and scripts, not shown in the app
  }

  return {
    ok: true,
    config: {
      apiBase: "https://sandbox-api.paddle.com",
      apiKey: env("PADDLE_API_KEY"),
      webhookSecret: env("PADDLE_WEBHOOK_SECRET"),
      clientToken: env("NEXT_PUBLIC_PADDLE_CLIENT_TOKEN"),
      prices,
    },
  };
}

/** The only trusted mapping from a Paddle price to a NABTA plan. Unknown prices are rejected. */
export function planForPrice(config: PaddleConfig, priceId: string): { plan: PlanId; period: BillingPeriod } | null {
  for (const [key, id] of Object.entries(config.prices)) {
    if (id === priceId) {
      const [plan, period] = key.split("_") as [PlanId, BillingPeriod];
      return { plan, period };
    }
  }
  return null;
}
