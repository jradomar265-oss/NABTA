"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { isLinkType, isTokenHash, PASSWORD_LINK_TYPES } from "@/lib/auth/email-link";
import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { siteOrigin } from "@/lib/server/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Uses an email link's one-time token. Runs only from the Continue button on /auth/link (a POST),
 * never from the GET that a mail scanner makes. Supabase checks the token: single use, short-lived,
 * and replaced by any newer link of the same kind.
 */
export async function confirmEmailLink(formData: FormData) {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");
  if (!isTokenHash(tokenHash) || !isLinkType(type)) redirect("/auth/link");

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?setup=required");

  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.user) {
    console.info("[email-link] not accepted", { type, code: error?.code ?? "no_user" });
    redirect(`/auth/link?state=expired&type=${type}`);
  }
  if (PASSWORD_LINK_TYPES.includes(type)) redirect(`/auth/set-password?mode=${type}`);
  redirect(await resolvePostAuthDestination({ supabase, user: data.user }));
}

export type ForgotState = { status?: "sent" | "invalid" | "tooMany" | "unavailable" };

const emailSchema = z.string().trim().toLowerCase().email().max(254);

// Best-effort limit per client address, on top of Supabase's own limits (one email per address a
// minute, and the project's hourly email cap). It keeps one visitor from spending the hourly email
// budget that school invitations also need. In memory: per server instance, reset on restart.
const WINDOW_MS = 15 * 60_000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function allow(key: string, now: number): boolean {
  const kept = (recent.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
  if (kept.length >= MAX_PER_WINDOW) {
    recent.set(key, kept);
    return false;
  }
  kept.push(now);
  recent.set(key, kept);
  if (recent.size > 5000) for (const [k, v] of recent) if (!v.some((at) => now - at < WINDOW_MS)) recent.delete(k);
  return true;
}

/**
 * "Forgot password" for accounts that sign in with a real email address. The reply is the same
 * whether or not an account uses the address (Supabase also answers an unknown address with an
 * empty success), so the page never reveals who has an account. Supabase errors are logged by code
 * only and shown as the same "sent" message, except a server without Supabase configured.
 */
export async function requestPasswordReset(_previous: ForgotState, formData: FormData): Promise<ForgotState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "invalid" };

  const h = await headers();
  const client = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  if (!allow(client, Date.now())) return { status: "tooMany" };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "unavailable" };
  let origin;
  try {
    origin = await siteOrigin();
  } catch {
    return { status: "unavailable" };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${origin}/auth/set-password?mode=recovery` });
  if (error) console.info("[email-link] recovery request", { code: error.code ?? "unknown", status: error.status ?? null });
  return { status: "sent" };
}
