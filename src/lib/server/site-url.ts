import { headers } from "next/headers";

/**
 * The public origin used in links that leave the site (invitation and recovery emails, OAuth returns).
 *
 * - NEXT_PUBLIC_SITE_URL wins when set (production: https://nabta.fun).
 * - In a production build without it, a link to localhost is refused rather than mailed: the request
 *   host is used only if it is not a local address. Supabase also checks every redirect against its
 *   Redirect URLs allow-list, so a forged Host header cannot send a link to another domain.
 * - In development the request host is used, localhost included.
 */
export function isLocalHost(host: string): boolean {
  const name = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  return name === "localhost" || name.endsWith(".localhost") || name === "::1" || /^127\./.test(name) || name === "0.0.0.0";
}

export function configuredSiteUrl(): string | null {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export async function siteOrigin(): Promise<string> {
  const configured = configuredSiteUrl();
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const local = isLocalHost(host);
  if (process.env.NODE_ENV === "production" && local && process.env.NABTA_ALLOW_LOCAL_LINKS !== "1") {
    // A production server with no site URL and a local Host: fail loudly instead of mailing a dead link.
    throw new Error("NEXT_PUBLIC_SITE_URL is not set; refusing to build an email link to a local address.");
  }
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}
