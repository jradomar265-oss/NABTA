"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { authFlows } from "@/i18n/messages/auth-flows";
import { getMessages } from "@/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const passwordSchema = z.object({
  password: z.string().min(8).max(72),
  confirm: z.string(),
}).refine((value) => value.password === value.confirm, { path: ["confirm"] });

/** Sets the password of the signed-in account, then opens its workspace. */
export async function setPassword(formData: FormData) {
  const { errors } = await getMessages(authFlows);
  const mode = formData.get("mode") === "recovery" ? "&mode=recovery" : "";
  const parsed = passwordSchema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) {
    redirect(`/auth/set-password?error=${encodeURIComponent(errors.passwordRules)}${mode}`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?setup=required");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?error=${encodeURIComponent(errors.reopenLink)}`);

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    redirect(`/auth/set-password?error=${encodeURIComponent(errors.passwordFailed)}${mode}`);
  }
  redirect(await resolvePostAuthDestination({ supabase, user }));
}

const tokensSchema = z.object({ access: z.string().min(20).max(4000), refresh: z.string().min(1).max(512) });

/**
 * Email links made by Supabase's default templates return the session in the URL
 * fragment, which the server never receives. The page passes the two tokens here
 * once, and they become the normal cookie session. Supabase verifies them.
 */
export async function adoptLinkSession(access: string, refresh: string): Promise<boolean> {
  const parsed = tokensSchema.safeParse({ access, refresh });
  if (!parsed.success) return false;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const { error } = await supabase.auth.setSession({ access_token: parsed.data.access, refresh_token: parsed.data.refresh });
  return !error;
}
