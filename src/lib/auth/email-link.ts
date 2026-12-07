/** Email link types NABTA accepts at /auth/confirm and /auth/link (Supabase `EmailOtpType` values). */
export const LINK_TYPES = ["invite", "recovery", "signup", "email", "email_change"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

/** Link types that end on the page where the person chooses a password. */
export const PASSWORD_LINK_TYPES: readonly LinkType[] = ["invite", "recovery"];

export function isLinkType(value: unknown): value is LinkType {
  return typeof value === "string" && (LINK_TYPES as readonly string[]).includes(value);
}

/** Supabase token hashes are hex (or url-safe base64 in some versions); anything else is refused before any call. */
export function isTokenHash(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,256}$/.test(value);
}

/** The heading/body group a link type uses on /auth/link ("email" is the newer name for a signup confirmation). */
export function linkCopyKey(type: LinkType): "invite" | "recovery" | "signup" | "email_change" {
  return type === "email" ? "signup" : type;
}
