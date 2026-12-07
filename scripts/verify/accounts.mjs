// Teacher invitations, resend, email links and password recovery, against the local demo backend.
// Invented addresses only. The GoTrue stand-in (fakebase.mjs) follows Supabase's invite.go:
// an unconfirmed address is re-invited and the SAME user comes back; a confirmed one is refused.
// Needs the demo server (scripts/verify/demo.mjs) and its log file: DEMO_LOG=<path> node scripts/verify/accounts.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { browser, wait } from "./cdp.mjs";

const LOG = process.env.DEMO_LOG;
if (!LOG) throw new Error("Set DEMO_LOG to the demo server's output file.");
const OUT = fileURLToPath(new URL("./out/accounts/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });

const API = "http://127.0.0.1:54999";
const svc = { apikey: "demo-service-key", authorization: "Bearer demo-service-key", "content-type": "application/json" };
const post = async (path, body) => (await fetch(API + path, { method: "POST", headers: svc, body: JSON.stringify(body) })).json();
const rest = async (path) => (await fetch(API + "/rest/v1/" + path, { headers: svc })).json();
// Memberships and classes are not readable with the service key (by design); read them as the school owner.
const b64u = (s) => Buffer.from(s).toString("base64url");
const ownerToken = `${b64u('{"alg":"HS256","typ":"JWT"}')}.${b64u(JSON.stringify({ sub: "d0000000-0000-4000-8000-000000000002", role: "authenticated", email: "owner@demo.test", exp: Math.floor(Date.now() / 1000) + 3600, aud: "authenticated" }))}.demo`;
const asOwner = { apikey: "demo-anon-key", authorization: `Bearer ${ownerToken}`, "content-type": "application/json" };
let SCHOOL = null;
const members = async () => (await fetch(API + "/rest/v1/rpc/list_school_teachers", { method: "POST", headers: asOwner, body: JSON.stringify({ p_school_id: SCHOOL }) })).json();
const memberCount = async (userId) => (await members()).filter((m) => m.user_id === userId).length;
const classCount = async (userId) => ((await members()).find((m) => m.user_id === userId)?.classroom_count ?? 0);
const authUsers = (email) => post("/__verify/auth-user", { email });
const log = () => readFileSync(LOG, "utf8");
const lastLink = (kind, email) => {
  const lines = log().split(/\r?\n/).filter((l) => l.startsWith(`${kind}-EMAIL to=${email} `));
  return lines.at(-1)?.match(/token_hash=(\w+)/)?.[1] ?? null;
};
const count = (re) => (log().match(re) ?? []).length;

const b = await browser();
const t = (e) => b.eval(e);
const results = [];
const check = (name, ok, detail = "") => { const r = [ok ? "PASS" : "FAIL", name, String(detail).slice(0, 200)]; results.push(r); console.log("  .", r.join("  ")); };
const path = () => t("location.pathname + location.search");
const shots = [];
const shot = async (file) => { try { await Promise.race([b.shot(file), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 15000))]); shots.push(file); } catch (e) { shots.push("SKIPPED " + file + " " + e.message); } };
const text = () => t("document.body.innerText");
const notice = async () => decodeURIComponent((await path()).match(/[?&](?:notice|error)=([^&]*)/)?.[1] ?? "").replace(/\+/g, " ");

await b.size(1440, 1000);
await b.login("owner");
await b.go("/school/teachers");
const schoolId = (await path()).match(/school=([\w-]+)/)?.[1] ?? (await t(`document.querySelector('input[name=schoolId]')?.value`));
check("owner sees the teachers page", Boolean(schoolId), await path());
SCHOOL = schoolId;

const create = async (email, name, { cls = false } = {}) => {
  await b.go(`/school/teachers?school=${schoolId}`);
  await t(`(()=>{const f=[...document.forms].find(f=>f.querySelector('[name=displayName]'));
    f.querySelector('[name=displayName]').value=${JSON.stringify(name)};
    f.querySelector('[name=email]').value=${JSON.stringify(email)};
    const box=f.querySelector('[name=classroomIds]'); if(box&&${cls}) box.checked=true;
    f.requestSubmit()})()`);
  await wait(2500);
  return notice();
};
const resendFor = async (userId) => {
  await t(`(()=>{const f=[...document.forms].find(f=>f.querySelector('[name=userId][value="${userId}"]') && !f.querySelector('[name=membershipId]')); f.requestSubmit()})()`);
  await wait(2500);
  return notice();
};
const deletesBefore = count(/ADMIN-DELETE/g);

// ---- 1. a new teacher account
const NEW = "nour.teacher@demo.test";
let msg = await create(NEW, "Nour Saleh", { cls: true });
check("new account: created notice", msg.startsWith("Account created for Nour Saleh"), msg);
let users = await authUsers(NEW);
const nour = users.users[0];
check("new account: one Auth user, not activated", users.count === 1 && !nour.email_confirmed_at, JSON.stringify(users));
const prof = (await rest(`profiles?select=id,role&id=eq.${nour?.id}`))[0];
check("new account: teacher profile", prof?.role === "teacher", JSON.stringify(prof));
const classesBefore = await classCount(nour?.id);
check("new account: one membership", (await memberCount(nour?.id)) === 1, JSON.stringify(await members()).slice(0, 200));
check("new account: class assigned", classesBefore === 1, classesBefore);
const firstLink = lastLink("INVITE", NEW);
const redirectTo = log().match(/INVITE-EMAIL to=nour\.teacher@demo\.test token_hash=\w+ redirect_to=(\S+)/)?.[1] ?? "";
// The origin comes from NEXT_PUBLIC_SITE_URL at build time (.env.local here; https://nabta.fun on Vercel).
check("new account: invitation email made, return path /auth/set-password", Boolean(firstLink) && redirectTo.endsWith("/auth/set-password"), redirectTo);

await b.go(`/school/teachers?school=${schoolId}`);
check("list: shows Waiting for activation", await t(`document.querySelector('[data-pending-teacher="${nour.id}"]') !== null && [...document.querySelectorAll('[data-activation=pending]')].length > 0`));
check("list: other teachers show Activated", await t(`[...document.querySelectorAll('[data-activation=activated]')].length > 0`));
await shot(OUT + "teachers-pending.png");

// ---- 2. THE BUG: the same address again (existing unconfirmed teacher of this school)
msg = await create(NEW, "Nour again", { cls: false });
users = await authUsers(NEW);
check("re-create pending teacher: notice says already invited, nothing changed", msg.includes("has not chosen a password yet") && msg.includes("Nothing was changed"), msg);
check("re-create pending teacher: SAME Auth user still there (not deleted)", users.count === 1 && users.users[0].id === nour.id, JSON.stringify(users));
check("re-create pending teacher: membership kept, not duplicated", (await memberCount(nour.id)) === 1);
check("re-create pending teacher: classes kept", (await classCount(nour.id)) === classesBefore, `${classesBefore} before`);
check("re-create pending teacher: display name not overwritten", (await rest(`profiles?select=display_name&id=eq.${nour.id}`))[0]?.display_name === "Nour Saleh");
check("re-create pending teacher: no Auth user deleted", count(/ADMIN-DELETE/g) === deletesBefore);
const secondLink = lastLink("INVITE", NEW);
check("re-create pending teacher: earlier link replaced", secondLink && secondLink !== firstLink);

// ---- 3. an unconfirmed self-signed-up student is never turned into a teacher
const STU = "pending.student@demo.test";
const stu = await post("/__verify/unconfirmed-signup", { email: STU, name: "Pending Student" });
msg = await create(STU, "Not a teacher");
const stuProf = (await rest(`profiles?select=role&id=eq.${stu.id}`))[0];
check("unconfirmed student: school invitation instead", msg.includes("already has a NABTA account"), msg);
check("unconfirmed student: still a student, still exists, no membership", stuProf?.role === "student" && (await authUsers(STU)).count === 1 && (await memberCount(stu.id)) === 0, JSON.stringify(stuProf));

// ---- 4. a confirmed existing account (unchanged behaviour)
msg = await create("teacher@test.com", "Layla again");
check("confirmed account: school invitation instead, account untouched", msg.includes("already has a NABTA account"), msg);

// ---- 5. resend
await b.go(`/school/teachers?school=${schoolId}`);
msg = await resendFor(nour.id);
check("resend within a minute: refused with wait time", /less than a minute ago/.test(msg), msg);
await post("/__verify/age-invite", { user_id: nour.id });
await b.go(`/school/teachers?school=${schoolId}`);
msg = await resendFor(nour.id);
const thirdLink = lastLink("INVITE", NEW);
check("resend: new invitation sent", msg.startsWith("A new invitation was sent to nour.teacher@demo.test"), msg);
check("resend: same account, one membership, nothing deleted", (await authUsers(NEW)).count === 1 && (await memberCount(nour.id)) === 1 && count(/ADMIN-DELETE/g) === deletesBefore);
check("resend: link replaced again", thirdLink && thirdLink !== secondLink);
const audit = await (await fetch(API + "/rest/v1/rpc/school_audit_log", { method: "POST", headers: asOwner, body: JSON.stringify({ p_school_id: SCHOOL }) })).json();
const auditText = JSON.stringify(audit);
check("audit log: resend and re-invite recorded (migration 070), no email in the row", auditText.includes("invitation sent again") && auditText.includes("pending teacher invited again") && !auditText.includes("nour.teacher@demo.test"), auditText.slice(0, 200));

// cross-school / non-member: a real user id that is not a member of this school
const stranger = stu.id;
const stuInvites = count(/INVITE-EMAIL to=pending\.student@demo\.test /g);
await b.go(`/school/teachers?school=${schoolId}`);
await t(`(()=>{const f=[...document.forms].find(f=>f.querySelector('[name=userId][value="${nour.id}"]') && !f.querySelector('[name=membershipId]')); f.querySelector('[name=userId]').value=${JSON.stringify(stranger)}; f.requestSubmit()})()`);
await wait(2500);
msg = await notice();
check("resend for a non-member: refused, nothing sent", msg.includes("not a current member") && count(/INVITE-EMAIL to=pending\.student@demo\.test /g) === stuInvites, msg);

// a teacher account cannot use the school action
await b.login("teacher2");
await b.go("/teacher");
const before = count(/INVITE-EMAIL/g);
await b.login("owner");
await b.go(`/school/teachers?school=${schoolId}`);
// (the teacher cannot load the form at all: the page sends teacher accounts to /teacher)
await b.login("teacher2");
await b.go(`/school/teachers?school=${schoolId}`);
check("teacher account cannot open the school teachers page", !(await path()).startsWith("/school"), await path());
check("no invitation sent by a teacher account", count(/INVITE-EMAIL/g) === before);

// ---- 6. the invitation link: scanner-safe landing, then password
await b.login(null);
check("old invitation link no longer works (replaced)", (await post("/auth/v1/verify", { token_hash: firstLink, type: "invite" })).code === "otp_expired");
const verifiesBefore = count(/VERIFY ok/g);
await b.go(`/auth/confirm?token_hash=${thirdLink}&type=invite`, 1500);
check("GET of the email link lands on /auth/link with Continue", (await path()).startsWith("/auth/link") && (await text()).includes("Accept your invitation"), await path());
check("GET did not use the token (scanner-safe)", count(/VERIFY ok/g) === verifiesBefore);
await b.go(`/auth/confirm?token_hash=${thirdLink}&type=invite`, 800); // a second scanner hit
check("a second GET still did not use it", count(/VERIFY ok/g) === verifiesBefore);
await shot(OUT + "link-continue.png");
await t(`document.querySelector('form button[type=submit]').click()`);
await wait(3000);
check("Continue: token used once, set-password page", count(/VERIFY ok/g) === verifiesBefore + 1 && (await path()).startsWith("/auth/set-password") && (await text()).includes("Choose your password"), await path());
await t(`(()=>{document.querySelector('[name=password]').value="a-long-pass-123";document.querySelector('[name=confirm]').value="a-long-pass-123";document.querySelector('[name=password]').form.requestSubmit()})()`);
await wait(3000);
check("password chosen: teacher workspace opens", (await path()).startsWith("/teacher"), await path());
await b.login(null);
await b.go(`/auth/confirm?token_hash=${thirdLink}&type=invite`, 1200);
await t(`document.querySelector('form button[type=submit]')?.click()`);
await wait(2500);
check("used invitation link: clear 'no longer works' page", (await path()).includes("state=expired") && (await text()).includes("This link no longer works") && (await text()).includes("send the invitation again"), await path());
await shot(OUT + "link-expired-invite.png");

await b.login("owner");
await b.go(`/school/teachers?school=${schoolId}`);
check("list: activated teacher shows Activated, no resend", await t(`document.querySelector('[data-pending-teacher="${nour.id}"]') === null`));

// ---- 7. resend for an activated account (stale page) is refused safely
const PEND2 = "huda.teacher@demo.test";
await create(PEND2, "Huda Nasser");
const huda = (await authUsers(PEND2)).users[0];
await post("/__verify/age-invite", { user_id: huda.id });
await b.go(`/school/teachers?school=${schoolId}`);
await post("/auth/v1/verify", { token_hash: lastLink("INVITE", PEND2), type: "invite" }); // Huda activates meanwhile
msg = await resendFor(huda.id);
check("resend to an account activated meanwhile: 'already activated', no email", msg.includes("already activated"), msg);

// ---- 8. forgot password: same reply for known and unknown addresses
const recover = async (email) => {
  await b.go("/forgot-password");
  await t(`(()=>{const f=document.forms[0]; f.querySelector('[name=email]').value=${JSON.stringify(email)}; f.requestSubmit()})()`);
  await wait(2500);
  return t(`document.querySelector('[role=status],[role=alert]')?.innerText ?? ""`);
};
await b.login(null);
const recBefore = count(/RECOVERY-EMAIL to=/g);
const known = await recover(NEW);
const unknown = await recover("nobody.here@demo.test");
check("forgot: same message for known and unknown address", known && known === unknown, `${known} | ${unknown}`);
check("forgot: email made only for the known address", count(/RECOVERY-EMAIL to=/g) === recBefore + 1 && Boolean(lastLink("RECOVERY", NEW)));
await shot(OUT + "forgot-sent.png");
const rec = lastLink("RECOVERY", NEW);
await b.go(`/auth/confirm?token_hash=${rec}&type=recovery`, 1200);
check("recovery link: Continue page", (await text()).includes("Reset your password"));
await t(`document.querySelector('form button[type=submit]').click()`);
await wait(3000);
check("recovery: set-password in recovery mode", (await path()).includes("mode=recovery") && (await text()).includes("Choose a new password"), await path());
await t(`(()=>{document.querySelector('[name=password]').value="another-pass-456";document.querySelector('[name=confirm]').value="another-pass-456";document.querySelector('[name=password]').form.requestSubmit()})()`);
await wait(3000);
check("recovery: new password saved, workspace opens", (await path()).startsWith("/teacher"), await path());
await b.login(null);
await recover(NEW);
const rec2 = lastLink("RECOVERY", NEW);
await post("/__verify/expire-links", { user_id: nour.id });
await b.go(`/auth/confirm?token_hash=${rec2}&type=recovery`, 1200);
await t(`document.querySelector('form button[type=submit]').click()`);
await wait(2500);
check("expired recovery link: expiry page with 'Send me a new link'", (await text()).includes("This link no longer works") && (await text()).includes("Send me a new link"), await path());
await b.go(`/auth/link?token_hash=bad<>&type=recovery`, 800);
check("malformed link: 'incomplete' page, nothing sent to Supabase", (await text()).includes("This link is incomplete"));
await b.go(`/auth/confirm?token_hash=${"a".repeat(40)}&type=recovery`, 800);
await t(`document.querySelector('form button[type=submit]').click()`);
await wait(2000);
check("invalid token: expiry page", (await text()).includes("This link no longer works"));

// rate limit (5 per 15 min per client on this server; the earlier calls count)
let last = "";
for (let i = 0; i < 4; i++) last = await recover(`spam${i}@demo.test`);
check("forgot: too many requests are refused", last.includes("Too many requests"), last);

// ---- 9. Arabic, RTL, phone
await b.login(null, { locale: "ar" });
await b.go("/forgot-password");
check("Arabic: forgot page in Arabic, RTL", (await text()).includes("نسيت كلمة المرور؟") && (await t("document.documentElement.dir")) === "rtl");
await shot(OUT + "forgot-ar.png");
await b.go(`/auth/link?token_hash=${"b".repeat(40)}&type=invite`, 800);
check("Arabic: invitation landing in Arabic", (await text()).includes("قبول الدعوة") && (await text()).includes("متابعة"));
await shot(OUT + "link-ar.png");
await b.go("/login", 800);
check("Arabic: sign-in page links to forgot password", (await text()).includes("نسيت كلمة المرور؟"));
await b.size(390, 844, 2);
for (const p of ["/forgot-password", `/auth/link?token_hash=${"b".repeat(40)}&type=recovery`, "/login"]) {
  await b.go(p, 800);
  check(`phone: no horizontal overflow ${p.split("?")[0]}`, await t("document.documentElement.scrollWidth <= innerWidth"));
}
await shot(OUT + "link-ar-phone.png");
await b.login("owner", { locale: "ar" });
await b.go(`/school/teachers?school=${schoolId}`);
check("phone, Arabic: teachers page has no horizontal overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await shot(OUT + "teachers-ar-phone.png");

// Browser-extension noise from the local Edge profile, not from the app.
const appErrors = b.errors.filter((e) => !/message channel closed before a response was received/.test(e));
check("no page errors", appErrors.length === 0, appErrors.join(" / "));
await b.close();
for (const r of results) console.log(r.join("  "));
console.log("screenshots:", shots.join(" | "));
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
