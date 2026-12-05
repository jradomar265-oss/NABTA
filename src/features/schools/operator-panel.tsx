import type { SupabaseClient } from "@supabase/supabase-js";

import { setSchoolPlan } from "@/app/actions/school-admin";
import { activateSchool, finalizeSchoolProvisioning, requestSchoolProvisioning } from "@/app/actions/schools";
import { Badge, buttonClasses, Card, Field, Input, inputClasses, SectionHeader } from "@/components/ui";
import { PLANS } from "@/lib/plans";

type ProvisioningRequest = { id: string; school_name: string; status: string; school_id: string | null };

/** Visible only to NABTA provisioning operators. */
export async function OperatorPanel({ supabase }: { supabase: SupabaseClient }) {
  const { data } = await supabase
    .from("school_provisioning_requests")
    .select("id, school_name, status, school_id")
    .order("created_at", { ascending: false })
    .limit(20);
  const requests = (data ?? []) as ProvisioningRequest[];

  return (
    <Card as="section" className="space-y-5 p-5 sm:p-6">
      <SectionHeader description="Create a school, activate it, then record the plan it agreed to. A school needs a plan before it can add anyone." eyebrow="NABTA operator" title="Set up schools" />
      <form action={requestSchoolProvisioning} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field htmlFor="schoolName" label="School name"><Input id="schoolName" maxLength={160} name="schoolName" required /></Field>
        <Field htmlFor="ownerUserId" label="Owner account ID"><Input id="ownerUserId" name="ownerUserId" required /></Field>
        <button className={buttonClasses("primary")} type="submit">Request school</button>
      </form>
      <ul className="divide-y divide-line">
        {requests.map((request) => (
          <li className="space-y-3 py-4" key={request.id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">{request.school_name} <Badge>{request.status === "consumed" ? "created" : request.status}</Badge></p>
              {request.status === "pending" ? (
                <form action={finalizeSchoolProvisioning}>
                  <input name="requestId" type="hidden" value={request.id} />
                  <button className={buttonClasses("secondary")} type="submit">Create school</button>
                </form>
              ) : null}
              {request.school_id ? (
                <form action={activateSchool}>
                  <input name="schoolId" type="hidden" value={request.school_id} />
                  <button className={buttonClasses("secondary")} type="submit">Activate</button>
                </form>
              ) : null}
            </div>
            {request.school_id ? (
              <form action={setSchoolPlan} className="grid gap-3 sm:grid-cols-4 sm:items-end">
                <input name="schoolId" type="hidden" value={request.school_id} />
                <select aria-label="Plan" className={inputClasses} name="plan">
                  {PLANS.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                </select>
                <select aria-label="Billing period" className={inputClasses} name="billingPeriod">
                  <option value="monthly">Monthly</option>
                  <option value="annual">Annual</option>
                </select>
                <Input aria-label="Valid until" name="validUntil" type="date" />
                <button className={buttonClasses("secondary")} type="submit">Save plan</button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
