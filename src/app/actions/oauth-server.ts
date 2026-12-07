"use server";

import { z } from "zod";
import { redirect } from "next/navigation";

import { authFlows } from "@/i18n/messages/auth-flows";
import { getMessages } from "@/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  authorizationId: z.string().trim().min(1).max(200),
});

async function decide(formData: FormData, decision: "approve" | "deny") {
  const { errors } = await getMessages(authFlows);
  const parsed = schema.safeParse({ authorizationId: formData.get("authorizationId") });
  if (!parsed.success) {
    redirect("/auth/authorize?error=" + encodeURIComponent(errors.invalidRequest));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect("/login?error=" + encodeURIComponent(errors.notConfigured));
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login?error=" + encodeURIComponent(errors.signInFirst));
  }

  const result = decision === "approve"
    ? await supabase.auth.oauth.approveAuthorization(parsed.data.authorizationId, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(parsed.data.authorizationId, { skipBrowserRedirect: true });

  if (result.error || !result.data?.redirect_url) {
    redirect("/auth/authorize?authorization_id=" + encodeURIComponent(parsed.data.authorizationId) + "&error=" + encodeURIComponent(errors.decisionFailed));
  }

  redirect(result.data.redirect_url);
}

export async function approveOAuthAuthorization(formData: FormData) {
  await decide(formData, "approve");
}

export async function denyOAuthAuthorization(formData: FormData) {
  await decide(formData, "deny");
}
