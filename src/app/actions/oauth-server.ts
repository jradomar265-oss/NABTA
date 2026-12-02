"use server";

import { z } from "zod";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  authorizationId: z.string().trim().min(1).max(200),
});

async function decide(formData: FormData, decision: "approve" | "deny") {
  const parsed = schema.safeParse({ authorizationId: formData.get("authorizationId") });
  if (!parsed.success) {
    redirect("/auth/authorize?error=" + encodeURIComponent("That authorization request is invalid."));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect("/login?error=" + encodeURIComponent("Authentication is unavailable until Supabase is configured."));
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login?error=" + encodeURIComponent("Sign in before authorizing an application."));
  }

  const result = decision === "approve"
    ? await supabase.auth.oauth.approveAuthorization(parsed.data.authorizationId, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(parsed.data.authorizationId, { skipBrowserRedirect: true });

  if (result.error || !result.data?.redirect_url) {
    redirect("/auth/authorize?authorization_id=" + encodeURIComponent(parsed.data.authorizationId) + "&error=" + encodeURIComponent("Your decision could not be saved. Please try again."));
  }

  redirect(result.data.redirect_url);
}

export async function approveOAuthAuthorization(formData: FormData) {
  await decide(formData, "approve");
}

export async function denyOAuthAuthorization(formData: FormData) {
  await decide(formData, "deny");
}
