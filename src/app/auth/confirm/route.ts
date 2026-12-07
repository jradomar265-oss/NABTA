import { NextResponse, type NextRequest } from "next/server";

import { LINK_TYPES } from "@/lib/auth/email-link";

/**
 * Email links that carry a `token_hash` (the Supabase email templates point here).
 *
 * A GET never uses the token. Mail security programs (Microsoft Safe Links, Mimecast, and others)
 * open every link in an email before the person does; if this GET verified the token, the scanner
 * would use the one-time link up and the teacher would see "expired". Instead the link moves to
 * /auth/link, which verifies only when the person presses Continue (a POST).
 */
export function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash") ?? "";
  const type = request.nextUrl.searchParams.get("type") ?? "";
  const target = new URL("/auth/link", request.url);
  if (tokenHash && (LINK_TYPES as readonly string[]).includes(type)) {
    target.searchParams.set("token_hash", tokenHash);
    target.searchParams.set("type", type);
  }
  const response = NextResponse.redirect(target, 303);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store");
  return response;
}
