import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { contactHref } from "@/lib/contact";
import { PLANS } from "@/lib/plans";

import { PlanCards } from "./plan-cards";

const LIMITS = [
  ["Teachers", "teachers"],
  ["Classrooms", "classes"],
  ["Students in each classroom", "studentsPerClass"],
  ["Teachers in each classroom", "teachersPerClass"],
] as const;

const QUESTIONS = [
  ["How does annual billing work?", "You pay for ten months and use twelve."],
  ["What happens when we reach a limit?", "You cannot add more until the plan changes. Nobody is removed and no work is deleted."],
  ["Can we pay on this page?", "No. The NABTA team sets up each school and its plan. Nothing is charged here."],
];

export function PricingExperience() {
  const hrefs = Object.fromEntries(PLANS.map((plan) => [plan.id, contactHref(`NABTA ${plan.name} plan`) ?? "/#start"]));

  return (
    <main>
      <section className="bg-plant-800 px-5 pb-56 pt-14 text-center text-white sm:px-8 sm:pt-20">
        <h1 className="mx-auto max-w-[18ch] text-balance text-4xl font-medium leading-[1.1] sm:text-6xl">A plan the size of your school</h1>
        <p className="mx-auto mt-5 max-w-[46ch] text-lg leading-8 text-white/85">One price for the whole school, in UAE dirhams.</p>
      </section>

      <div className="mx-auto -mt-44 w-full max-w-[75rem] px-5 pb-16 sm:px-8 sm:pb-20">
        <PlanCards hrefs={hrefs} />
      </div>

      <section className="border-t border-line bg-surface py-16 sm:py-20">
        <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-8">
          <h2 className="text-3xl font-medium sm:text-4xl" id="compare">Compare the plans</h2>
          <div aria-labelledby="compare" className="relative mt-8 overflow-x-auto" role="region" tabIndex={0}>
            <table className="w-full min-w-[40rem] border-collapse text-start text-base">
              <thead>
                <tr className="border-b-2 border-ink">
                  <td className="py-4" />
                  {PLANS.map((plan) => <th className="px-4 py-4 text-start font-semibold" key={plan.id} scope="col">{plan.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {LIMITS.map(([label, key]) => (
                  <tr className="border-b border-line" key={key}>
                    <th className="py-4 pe-4 text-start font-normal" scope="row">{label}</th>
                    {PLANS.map((plan) => <td className="px-4 py-4 font-medium tabular-nums" key={plan.id}>{plan.limits[key]}</td>)}
                  </tr>
                ))}
                {PLANS.flatMap((owner, level) => owner.features.map((feature) => (
                  <tr className="border-b border-line" key={feature.label}>
                    <th className="py-4 pe-4 text-start font-normal" scope="row">{feature.label}</th>
                    {PLANS.map((plan, index) => (
                      <td className="px-4 py-4 text-sm" key={plan.id}>
                        {index < level ? <span className="text-ink-muted"><span aria-hidden="true">–</span><span className="sr-only">Not included</span></span>
                          : feature.soon ? <span className="text-ink-soft">Coming later</span>
                            : <><Icon className="text-plant-600" name="check" size={20} /><span className="sr-only">Included</span></>}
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
        <h2 className="text-3xl font-medium sm:text-4xl">Before you choose</h2>
        <dl className="mt-8 grid gap-8 md:grid-cols-3">
          {QUESTIONS.map(([question, answer]) => (
            <div key={question}>
              <dt className="text-lg font-semibold">{question}</dt>
              <dd className="mt-2 leading-7 text-ink-soft">{answer}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-10 text-ink-soft">Already have a school on NABTA? <Link className="font-medium text-plant-700 underline underline-offset-4" href="/teacher/school/subscription">See your plan</Link></p>
      </section>
    </main>
  );
}
