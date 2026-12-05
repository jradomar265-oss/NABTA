/** Public address for demo and plan requests. Unset until the owner chooses one. */
const address = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();

/** A mail link for a request, or null while no address is configured. */
export function contactHref(subject: string) {
  return address ? `mailto:${address}?subject=${encodeURIComponent(subject)}` : null;
}
