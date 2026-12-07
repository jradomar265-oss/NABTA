// Unit checks for src/lib/auth/invite-state.ts, src/lib/auth/email-link.ts and src/lib/server/site-url.ts (pure parts).
// Run: node --experimental-strip-types scripts/auth/check_invite_state.mjs
import assert from "node:assert/strict";

const s = await import("../../src/lib/auth/invite-state.ts");
const l = await import("../../src/lib/auth/email-link.ts");

const results = [];
const check = (name, fn) => {
  try { fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name, e.message]); }
};

const T = Date.parse("2026-12-07T10:00:00.000Z");
const at = (ms) => new Date(T + ms).toISOString();

// What Supabase returns from inviteUserByEmail in each case (shapes from GoTrue invite.go / mail.go).
const fresh = { id: "a", created_at: at(0), invited_at: at(3), email_confirmed_at: null, last_sign_in_at: null };
const reinvitedPending = { id: "b", created_at: at(-2 * 86400_000), invited_at: at(0), email_confirmed_at: null };
const pendingSelfSignup = { id: "c", created_at: at(-3600_000), invited_at: at(0), email_confirmed_at: null }; // student who never confirmed
const confirmed = { id: "d", created_at: at(-86400_000), invited_at: at(-86000_000), email_confirmed_at: at(-85000_000) };
const signedInOnly = { id: "e", created_at: at(0), invited_at: at(1), last_sign_in_at: at(5000) };
const doubleClick = { id: "f", created_at: at(0), invited_at: at(900), email_confirmed_at: null }; // second request 0.9 s later

check("new account from this invite is new", () => assert.equal(s.createdByThisInvite(fresh), true));
check("existing unconfirmed teacher re-invited is NOT new", () => assert.equal(s.createdByThisInvite(reinvitedPending), false));
check("unconfirmed self-signed-up student is NOT new (never promoted)", () => assert.equal(s.createdByThisInvite(pendingSelfSignup), false));
check("confirmed account is NOT new", () => assert.equal(s.createdByThisInvite(confirmed), false));
check("an account that signed in is NOT new", () => assert.equal(s.createdByThisInvite(signedInOnly), false));
check("missing timestamps answer NOT new (safe side)", () => {
  assert.equal(s.createdByThisInvite({ id: "x", created_at: at(0) }), false);
  assert.equal(s.createdByThisInvite({ id: "x", invited_at: at(0) }), false);
  assert.equal(s.createdByThisInvite({ id: "x", created_at: "garbage", invited_at: at(0) }), false);
});
check("invited_at slightly before created_at (clock order) still new", () => assert.equal(s.createdByThisInvite({ id: "x", created_at: at(5), invited_at: at(0) }), true));
check("double click within 1.5 s looks new: rollback relies on the membership guard (see accounts.mjs)", () => assert.equal(s.createdByThisInvite(doubleClick), true));

check("activated: confirmed address", () => assert.equal(s.isActivated(confirmed), true));
check("activated: confirmed_at only", () => assert.equal(s.isActivated({ id: "x", confirmed_at: at(0) }), true));
check("not activated: pending invite", () => assert.equal(s.isActivated(reinvitedPending), false));
check("activationState values", () => {
  assert.equal(s.activationState(confirmed), "activated");
  assert.equal(s.activationState(fresh), "pending");
  assert.equal(s.activationState(null), "unknown");
});

check("resend wait: 60 s after an invite", () => {
  assert.equal(s.resendWaitMs({ id: "x", invited_at: at(0) }, T + 10_000), 50_000);
  assert.equal(s.resendWaitMs({ id: "x", invited_at: at(0) }, T + 61_000), 0);
  assert.equal(s.resendWaitMs({ id: "x" }, T), 0);
});

check("link types accepted", () => {
  for (const t of ["invite", "recovery", "signup", "email", "email_change"]) assert.equal(l.isLinkType(t), true, t);
  for (const t of ["magiclink", "sms", "", null, "invite;drop"]) assert.equal(l.isLinkType(t), false, String(t));
});
check("token hash shape", () => {
  assert.equal(l.isTokenHash("a".repeat(56)), true);
  assert.equal(l.isTokenHash("pkce_" + "0f".repeat(28)), true);
  assert.equal(l.isTokenHash("short"), false);
  assert.equal(l.isTokenHash("abc<script>".padEnd(40, "x")), false);
  assert.equal(l.isTokenHash("x".repeat(300)), false);
});
check("password link types", () => assert.deepEqual([...l.PASSWORD_LINK_TYPES], ["invite", "recovery"]));

// site-url.ts imports next/headers; test only the pure helpers by evaluating them in isolation.
const src = (await import("node:fs")).readFileSync(new URL("../../src/lib/server/site-url.ts", import.meta.url), "utf8");
const isLocal = src.match(/export function isLocalHost[\s\S]*?\n}\n/)[0].replace("export function isLocalHost(host: string): boolean", "function isLocalHost(host)");
const fnLocal = new Function(`${isLocal}; return isLocalHost;`)();
check("local hosts recognised", () => {
  for (const h of ["localhost", "localhost:3000", "127.0.0.1:3100", "[::1]:3000", "app.localhost", "0.0.0.0"]) assert.equal(fnLocal(h), true, h);
  for (const h of ["nabta.fun", "www.nabta.fun", "localhost.evil.com", "nabta-git-x.vercel.app"]) assert.equal(fnLocal(h), false, h);
});

for (const r of results) console.log(r.join("  "));
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
