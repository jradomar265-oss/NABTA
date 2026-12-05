"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { checkoutStatus, startCheckout } from "@/app/actions/billing";
import { Icon } from "@/components/ui/icon";
import { findPlan, usd, type BillingPeriod, type PlanId } from "@/lib/plans";

/** The fields of a Paddle.js checkout event that the order summary reads. */
type CheckoutEvent = {
  name?: string;
  data?: {
    currency_code?: string;
    totals?: { subtotal?: number; discount?: number; tax?: number; total?: number };
    recurring_totals?: { total?: number };
  };
};
type PaddleGlobal = {
  Environment: { set: (env: "sandbox") => void };
  Initialize: (options: { token: string; checkout?: { settings: Record<string, unknown> }; eventCallback?: (event: CheckoutEvent) => void }) => void;
  Checkout: { open: (options: { transactionId: string; settings?: Record<string, unknown> }) => void };
};
declare global {
  interface Window { Paddle?: PaddleGlobal }
}

const SCRIPT = "https://cdn.paddle.com/paddle/v2/paddle.js";
const FRAME = "nabta-checkout";
const SETTINGS = {
  displayMode: "inline",
  frameTarget: FRAME,
  frameInitialHeight: 450,
  frameStyle: "width: 100%; min-width: 312px; background-color: transparent; border: none;",
  variant: "one-page",
  theme: "light",
  locale: "en",
  allowLogout: false,
};

// Paddle.js is initialised once per page load; each checkout listens through this set.
const listeners = new Set<(event: CheckoutEvent) => void>();
let ready: Promise<PaddleGlobal> | null = null;

/** Loads Paddle.js once, in Sandbox, with the client-side token (never an API key). */
function loadPaddle(token: string): Promise<PaddleGlobal> {
  ready ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      const paddle = window.Paddle;
      if (!paddle) return reject(new Error("Paddle.js did not load"));
      paddle.Environment.set("sandbox");
      paddle.Initialize({ token, checkout: { settings: SETTINGS }, eventCallback: (event) => listeners.forEach((listen) => listen(event)) });
      resolve(paddle);
    };
    script.onerror = () => reject(new Error("Paddle.js could not be loaded"));
    document.head.appendChild(script);
  });
  return ready;
}

type Totals = { currency: string; subtotal: number; discount: number; tax: number; total: number; recurring: number | null };
type Stage = "loading" | "ready" | "paid" | "active" | "slow" | "error";

/**
 * NABTA's own payment page. Paddle's secure frame takes the card details on the right;
 * the order summary on the left shows the plan and the totals Paddle reports, tax included.
 */
export function PaddleCheckout({ schoolId, plan, period, clientToken }: {
  schoolId: string; plan: PlanId; period: BillingPeriod; clientToken: string;
}) {
  const details = findPlan(plan)!;
  const [stage, setStage] = useState<Stage>("loading");
  const [message, setMessage] = useState("");
  const [totals, setTotals] = useState<Totals | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    const listen = (event: CheckoutEvent) => {
      if (event.name === "checkout.loaded") setStage("ready");
      if (event.data?.totals && event.name !== "checkout.error" && event.name !== "checkout.warning") {
        const t = event.data.totals;
        setTotals({
          currency: event.data.currency_code ?? "USD",
          subtotal: Number(t.subtotal ?? 0),
          discount: Number(t.discount ?? 0),
          tax: Number(t.tax ?? 0),
          total: Number(t.total ?? 0),
          recurring: event.data.recurring_totals?.total === undefined ? null : Number(event.data.recurring_totals.total),
        });
      }
      if (event.name === "checkout.completed") setStage("paid");
    };
    listeners.add(listen);
    return () => { listeners.delete(listen); };
  }, []);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    startCheckout({ schoolId, plan, period })
      .then(async (result) => {
        if ("error" in result) throw new Error(result.error);
        const paddle = await loadPaddle(clientToken).catch(() => {
          throw new Error("The payment form could not be loaded. Check your connection and reload the page.");
        });
        paddle.Checkout.open({ transactionId: result.transactionId, settings: SETTINGS });
      })
      .catch((error: Error) => {
        setMessage(error.message);
        setStage("error");
      });
  }, [schoolId, plan, period, clientToken]);

  // After payment, the plan turns on only when Paddle's signed webhook arrives. Watch for it.
  useEffect(() => {
    if (stage !== "paid") return;
    let tries = 0;
    const timer = window.setInterval(async () => {
      tries += 1;
      const status = await checkoutStatus(schoolId).catch(() => null);
      if (status?.active) {
        window.clearInterval(timer);
        setStage("active");
      } else if (tries >= 15) {
        window.clearInterval(timer);
        setStage("slow");
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [stage, schoolId]);

  const back = `/school/subscription?school=${schoolId}`;
  const annual = period === "annual";
  const listPrice = annual ? details.annual : details.monthly;
  const money = (amount: number) => format(amount, totals?.currency ?? "USD");

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Order summary */}
      <section aria-labelledby="order" className="overflow-hidden rounded-2xl bg-plant-800 text-white lg:sticky lg:top-6">
        <div className="p-6 sm:p-8">
          <p className="text-sm font-medium text-white/70" id="order">Your order</p>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-3xl font-semibold">NABTA {details.name}</h2>
            <p className="text-lg"><span className="font-semibold tabular-nums">{usd(listPrice)}</span><span className="text-white/70">{annual ? " / year" : " / month"}</span></p>
          </div>
          <p className="mt-1 text-sm text-white/70">{details.audience}</p>

          <div aria-label="Billing period" className="mt-5 grid grid-cols-2 rounded-full bg-white/10 p-1 text-sm font-medium" role="group">
            {(["monthly", "annual"] as const).map((option) => {
              const on = option === period;
              const label = option === "annual" ? "Yearly" : "Monthly";
              return on || stage === "paid" || stage === "active" ? (
                <span aria-current={on ? "true" : undefined} className={`flex min-h-11 items-center justify-center rounded-full ${on ? "bg-white text-plant-800" : "text-white/50"}`} key={option}>{label}</span>
              ) : (
                <Link className="flex min-h-11 items-center justify-center gap-2 rounded-full text-white/85 hover:bg-white/10" href={`/school/subscription/checkout?school=${schoolId}&plan=${plan}&period=${option}`} key={option}>
                  {label}
                  {option === "annual" ? <span className="rounded-full bg-gold-300 px-2 py-0.5 text-xs font-semibold text-charcoal">2 months free</span> : null}
                </Link>
              );
            })}
          </div>

          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Limit label="teachers" value={details.limits.teachers} />
            <Limit label="classes" value={details.limits.classes} />
            <Limit label="students per class" value={details.limits.studentsPerClass} />
            <Limit label="teachers per class" value={details.limits.teachersPerClass} />
          </ul>
          <ul className="mt-5 space-y-2 border-t border-white/15 pt-5 text-sm">
            {details.features.filter((feature) => !feature.soon).slice(0, 4).map((feature) => (
              <li className="flex items-start gap-2.5 text-white/85" key={feature.label}>
                <Icon className="mt-0.5 shrink-0 text-plant-300" name="check" size={16} />
                {feature.label}
              </li>
            ))}
          </ul>
        </div>

        <dl aria-live="polite" className="space-y-2 bg-black/20 p-6 text-sm sm:px-8">
          {totals ? (
            <>
              <Row label="Subtotal" value={money(totals.subtotal)} />
              {totals.discount ? <Row label="Discount" value={`− ${money(totals.discount)}`} /> : null}
              <Row label="Tax" value={money(totals.tax)} />
              <div className="flex items-baseline justify-between border-t border-white/15 pt-3">
                <dt className="font-semibold">Due today</dt>
                <dd className="text-2xl font-semibold tabular-nums">{money(totals.total)}</dd>
              </div>
              {totals.recurring !== null ? (
                <p className="text-white/70">Then {money(totals.recurring)} every {annual ? "year" : "month"}, until you cancel.</p>
              ) : null}
            </>
          ) : (
            <p className="text-white/70">{stage === "error" ? "Totals are not available." : "Paddle is working out the total, with any tax for your country."}</p>
          )}
        </dl>
      </section>

      {/* Payment */}
      <section aria-labelledby="payment" className="rounded-2xl border border-line bg-surface p-5 sm:p-8">
        {stage === "paid" || stage === "active" || stage === "slow" ? (
          <Done schoolLink={back} stage={stage} plan={details.name} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="t-section" id="payment">Payment details</h2>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-plant-50 px-3 py-1 text-xs font-semibold text-plant-700">
                <Icon name="lock" size={16} />Secure payment
              </p>
            </div>
            <p className="mt-1 text-sm text-ink-muted">Your card goes straight to Paddle, NABTA&apos;s payment partner. NABTA never sees it.</p>

            {stage === "error" ? (
              <div className="mt-6 rounded-xl border border-danger-700/30 bg-danger-700/5 p-5 text-sm text-danger-700" role="alert">
                <p className="font-semibold">The payment form could not open.</p>
                <p className="mt-1">{message}</p>
                <Link className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href={back}>Back to plans</Link>
              </div>
            ) : null}

            {stage === "loading" ? (
              <div aria-label="Loading the payment form" className="mt-6 space-y-4" role="status">
                {[0, 1, 2].map((row) => <div className="h-12 animate-pulse rounded-lg bg-surface-muted" key={row} />)}
                <div className="h-12 animate-pulse rounded-full bg-plant-100" />
              </div>
            ) : null}
            <div className={`${FRAME} mt-4 ${stage === "error" ? "hidden" : ""}`} />

            <p className="mt-6 flex items-center gap-2 border-t border-line pt-4 text-xs text-ink-muted">
              <Icon className="shrink-0" name="lock" size={16} />
              Test mode (Paddle Sandbox): no real money is taken. Cancel any time from the Subscription page.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function Done({ stage, plan, schoolLink }: { stage: Stage; plan: string; schoolLink: string }) {
  const active = stage === "active";
  return (
    <div aria-live="polite" className="flex flex-col items-center py-10 text-center" role="status">
      <span className={`flex size-16 items-center justify-center rounded-full ${active ? "bg-plant-600 text-white" : "bg-plant-50 text-plant-600"}`}>
        {active ? <Icon name="check" size={28} /> : <span className="size-7 animate-spin rounded-full border-[3px] border-plant-200 border-t-plant-600" />}
      </span>
      <h2 className="mt-5 text-2xl font-semibold text-ink" id="payment">
        {active ? `${plan} is active` : stage === "slow" ? "Payment received" : "Payment received"}
      </h2>
      <p className="mt-2 max-w-[42ch] text-sm leading-6 text-ink-soft">
        {active
          ? "Your school can now add the teachers and classes in its plan. Paddle emails the receipt."
          : stage === "slow"
            ? "Paddle has not confirmed the subscription yet. It usually takes a minute; the plan turns on by itself."
            : "Paddle is confirming the subscription. This takes a few seconds."}
      </p>
      {active || stage === "slow" ? (
        <Link className="press mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-plant-600 px-6 font-semibold text-white hover:bg-plant-700" href={schoolLink}>
          Go to the subscription<Icon name="arrow-right" size={16} />
        </Link>
      ) : null}
    </div>
  );
}

function Limit({ value, label }: { value: number; label: string }) {
  return (
    <li>
      <span className="block text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-white/70">{label}</span>
    </li>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-white/70">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function format(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
