import { NextResponse, type NextRequest } from "next/server";

import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("The sign-in response was incomplete. Please try again."), request.url));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/login?setup=required", request.url));
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("That sign-in could not be completed. Please try again."), request.url));
  }

  const destination = data.user
    ? await resolvePostAuthDestination({ supabase, user: data.user })
    : "/onboarding";

  return NextResponse.redirect(new URL(destination, request.url));
}
