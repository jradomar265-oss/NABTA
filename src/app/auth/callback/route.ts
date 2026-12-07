import { NextResponse, type NextRequest } from "next/server";

import { authFlows } from "@/i18n/messages/auth-flows";
import { getMessages } from "@/i18n/server";
import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { errors } = await getMessages(authFlows);
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent(errors.callbackIncomplete), request.url));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/login?setup=required", request.url));
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent(errors.callbackFailed), request.url));
  }

  const destination = data.user
    ? await resolvePostAuthDestination({ supabase, user: data.user })
    : "/onboarding";

  return NextResponse.redirect(new URL(destination, request.url));
}
