import type { SupabaseClient } from "@supabase/supabase-js";

import { setSchoolPlan } from "@/app/actions/school-admin";
import { activateSchool, finalizeSchoolProvisioning, requestSchoolProvisioning } from "@/app/actions/schools";
import { Badge, buttonClasses, Card, Field, Input, inputClasses, SectionHeader } from "@/components/ui";
import { schoolOverview } from "@/i18n/messages/school-overview";
import { getMessages } from "@/i18n/server";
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
  const t = (await getMessages(schoolOverview)).operator;
  const statusLabel = (status: string) => {
    const key = status === "consumed" ? "created" : status;
    return key in t.status ? t.status[key as keyof typeof t.status] : status;
  };

  return (
    <Card as="section" className="space-y-5 p-5 sm:p-6">
      <SectionHeader description={t.description} eyebrow={t.eyebrow} title={t.title} />
      <form action={requestSchoolProvisioning} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field htmlFor="schoolName" label={t.schoolName}><Input id="schoolName" maxLength={160} name="schoolName" required /></Field>
        <Field htmlFor="ownerUserId" label={t.ownerId}><Input dir="ltr" id="ownerUserId" name="ownerUserId" required /></Field>
        <button className={buttonClasses("primary")} type="submit">{t.request}</button>
      </form>
      <ul className="divide-y divide-line">
        {requests.map((request) => (
          <li className="space-y-3 py-4" key={request.id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">{request.school_name} <Badge>{statusLabel(request.status)}</Badge></p>
              {request.status === "pending" ? (
                <form action={finalizeSchoolProvisioning}>
                  <input name="requestId" type="hidden" value={request.id} />
                  <button className={buttonClasses("secondary")} type="submit">{t.create}</button>
                </form>
              ) : null}
              {request.school_id ? (
                <form action={activateSchool}>
                  <input name="schoolId" type="hidden" value={request.school_id} />
                  <button className={buttonClasses("secondary")} type="submit">{t.activate}</button>
                </form>
              ) : null}
            </div>
            {request.school_id ? (
              <form action={setSchoolPlan} className="grid gap-3 sm:grid-cols-4 sm:items-end">
                <input name="schoolId" type="hidden" value={request.school_id} />
                <select aria-label={t.plan} className={inputClasses} name="plan">
                  {PLANS.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                </select>
                <select aria-label={t.period} className={inputClasses} name="billingPeriod">
                  <option value="monthly">{t.monthly}</option>
                  <option value="annual">{t.annual}</option>
                </select>
                <Input aria-label={t.validUntil} name="validUntil" type="date" />
                <button className={buttonClasses("secondary")} type="submit">{t.savePlan}</button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
