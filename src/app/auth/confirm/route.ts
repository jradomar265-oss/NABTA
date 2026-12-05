import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Link types that end on the page where the person chooses a password. */
const PASSWORD_TYPES: EmailOtpType[] = ["invite", "recovery"];
const TYPES: EmailOtpType[] = ["invite", "recovery", "signup", "email", "email_change", "magiclink"];

/**
 * Email links that carry a `token_hash` (the Supabase email templates point here).
 * The hash is verified on the server, so the session never passes through the URL fragment.
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const fail = (message: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, request.url));

  if (!tokenHash || !type || !TYPES.includes(type)) return fail("That link is incomplete. Ask your school to send a new one.");

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.redirect(new URL("/login?setup=required", request.url));

  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.user) return fail("That link has expired or was already used. Ask your school to send a new one.");

  if (PASSWORD_TYPES.includes(type)) return NextResponse.redirect(new URL("/auth/set-password", request.url));
  return NextResponse.redirect(new URL(await resolvePostAuthDestination({ supabase, user: data.user }), request.url));
}
