/**
 * Reading the state of a Supabase Auth user around invitations. Pure functions, no I/O,
 * so they can be checked without a server (scripts/auth/check_invite_state.mjs).
 *
 * Why this exists: `auth.admin.inviteUserByEmail` does NOT fail for an address that already
 * has an unconfirmed account. Supabase Auth (GoTrue, invite.go) re-sends the invitation and
 * returns that EXISTING user. Only a confirmed account is refused (422 email_exists).
 * Code that treats every returned user as "just created" will promote or delete someone else's account.
 */

export type AuthUserLike = {
  id: string;
  created_at?: string | null;
  invited_at?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  last_sign_in_at?: string | null;
};

/** GoTrue sets created_at and invited_at in the same request when it creates the user; a re-invite moves only invited_at. */
const SAME_REQUEST_MS = 1500;

const time = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

/** The person has confirmed the address or signed in at least once (an invited user confirms by accepting the link). */
export function isActivated(user: AuthUserLike): boolean {
  return Boolean(time(user.email_confirmed_at) ?? time(user.confirmed_at) ?? time(user.last_sign_in_at));
}

/**
 * True only when the invite call that returned `user` created it. Both timestamps come from the
 * Auth server's own clock, so clock skew between this server and Supabase does not matter.
 * Unknown or missing timestamps answer false: the safe side is "existing account".
 */
export function createdByThisInvite(user: AuthUserLike): boolean {
  if (isActivated(user)) return false;
  const created = time(user.created_at);
  const invited = time(user.invited_at);
  if (created === null || invited === null) return false;
  // GoTrue stamps invited_at with Go's clock and created_at on insert; allow either order within the window.
  return Math.abs(invited - created) <= SAME_REQUEST_MS;
}

/** Supabase applies no per-user limit to re-invites, so NABTA waits this long between two invitation emails to one person. */
export const RESEND_WAIT_MS = 60_000;

/** Milliseconds left before another invitation email may be sent to this user (0 = may send now). */
export function resendWaitMs(user: AuthUserLike, now: number): number {
  const invited = time(user.invited_at);
  if (invited === null) return 0;
  return Math.max(0, invited + RESEND_WAIT_MS - now);
}

export type ActivationState = "activated" | "pending" | "unknown";

/** For the school's teacher list. */
export function activationState(user: AuthUserLike | null | undefined): ActivationState {
  if (!user) return "unknown";
  return isActivated(user) ? "activated" : "pending";
}
