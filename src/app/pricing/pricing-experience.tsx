import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { pricing } from "@/i18n/messages/pricing";
import { getI18n } from "@/i18n/server";
import { contactHref } from "@/lib/contact";
import { PLANS } from "@/lib/plans";

import { PlanCards } from "./plan-cards";

const LIMITS = ["teachers", "classes", "studentsPerClass", "teachersPerClass"] as const;
const QUESTIONS = ["annual", "limit", "pay"] as const;

export async function PricingExperience() {
  const { m, fmt } = await getI18n(pricing);
  const t = m.page;
  // The email subject stays in English: it is read by the NABTA team.
  const hrefs = Object.fromEntries(PLANS.map((plan) => [plan.id, contactHref(`NABTA ${plan.name} plan`) ?? "/#start"]));

  return (
    <main>
      <section className="bg-plant-800 px-5 pb-56 pt-14 text-center text-white sm:px-8 sm:pt-20">
        <h1 className="mx-auto max-w-[18ch] text-balance text-4xl font-medium leading-[1.1] sm:text-6xl">{t.title}</h1>
        <p className="mx-auto mt-5 max-w-[46ch] text-lg leading-8 text-white/85">{t.lead}</p>
      </section>

      <div className="mx-auto -mt-44 w-full max-w-[75rem] px-5 pb-16 sm:px-8 sm:pb-20">
        <PlanCards hrefs={hrefs} />
      </div>

      <section className="border-t border-line bg-surface py-16 sm:py-20">
        <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
          <h2 className="text-3xl font-medium sm:text-4xl" id="compare">{t.compare}</h2>
          <div aria-labelledby="compare" className="relative mt-8 overflow-x-auto" role="region" tabIndex={0}>
            <table className="w-full min-w-[40rem] border-collapse text-start text-base">
              <thead>
                <tr className="border-b-2 border-ink">
                  <td className="py-4" />
                  {PLANS.map((plan) => <th className="px-4 py-4 text-start font-semibold" key={plan.id} scope="col">{plan.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {LIMITS.map((key) => (
                  <tr className="border-b border-line" key={key}>
                    <th className="py-4 pe-4 text-start font-normal" scope="row">{t.limits[key]}</th>
                    {PLANS.map((plan) => <td className="px-4 py-4 font-medium tabular-nums" key={plan.id}>{fmt.number(plan.limits[key])}</td>)}
                  </tr>
                ))}
                {PLANS.flatMap((owner, level) => owner.features.map((feature) => (
                  <tr className="border-b border-line" key={feature.key}>
                    <th className="py-4 pe-4 text-start font-normal" scope="row">{m.features[feature.key]}</th>
                    {PLANS.map((plan, index) => (
                      <td className="px-4 py-4 text-sm" key={plan.id}>
                        {index < level ? <span className="text-ink-muted"><span aria-hidden="true">–</span><span className="sr-only">{t.notIncluded}</span></span>
                          : feature.soon ? <span className="text-ink-soft">{t.comingLater}</span>
                            : <><Icon className="text-plant-600" name="check" size={20} /><span className="sr-only">{t.included}</span></>}
                      </td>
                    ))}
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[75rem] px-5 py-16 sm:px-8 sm:py-20">
        <h2 className="text-3xl font-medium sm:text-4xl">{t.beforeYouChoose}</h2>
        <dl className="mt-8 grid gap-8 md:grid-cols-3">
          {QUESTIONS.map((key) => (
            <div key={key}>
              <dt className="text-lg font-semibold">{t.questions[key].q}</dt>
              <dd className="mt-2 leading-7 text-ink-soft">{t.questions[key].a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-10 text-ink-soft">
          {fmt.rich(t.already, { link: (chunk) => <Link className="font-medium text-plant-700 underline underline-offset-4" href="/school/subscription">{chunk}</Link> })}
        </p>
      </section>
    </main>
  );
}
