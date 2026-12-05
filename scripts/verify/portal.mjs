import { fileURLToPath } from "node:url";
// School portal check against the local demo backend (invented data only).
import { browser, wait } from "./cdp.mjs";
const OUT = fileURLToPath(new URL("./out/portal/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const b = await browser();
const t = (e) => b.eval(e);
const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name, detail]); };
const path = () => t("location.pathname + location.search");
const text = () => t("document.body.innerText");
const nav = () => t(`[...document.querySelectorAll('nav[aria-label="School portal"]')][0]?.innerText.split("\\n").filter(Boolean) ?? []`);

await b.size(1440, 1000);

// 1. a school manager account never enters the teacher workspace, old links included
await b.login("owner");
await b.go("/teacher/school/teachers?q=x");
check("school account: teacher links lead to the portal", (await path()).startsWith("/school"), await path());
await b.go("/teacher");
check("school account: /teacher leads to the portal", (await path()).startsWith("/school"), await path());

// 2. owner portal
await b.go("/school");
const ownerNav = await nav();
check("owner sees management pages", ["Subscription", "Settings", "Analytics"].every((x) => ownerNav.includes(x)), ownerNav.join(" | "));
check("portal shell, not teacher shell", (await text()).includes("School portal") && !(await t(`!!document.querySelector('nav[aria-label="Teacher"]')`)));
await b.shot(OUT + "owner-overview.png");

// 3. create a teacher account
await b.go("/school/teachers");
await b.shot(OUT + "owner-teachers.png", { full: true });
const fill = (email, name) => t(`(()=>{const f=[...document.forms].find(f=>f.querySelector('[name=displayName]'));
  f.querySelector('[name=displayName]').value=${JSON.stringify(name)};
  f.querySelector('[name=email]').value=${JSON.stringify(email)};
  const box=f.querySelector('[name=classroomIds]'); if(box) box.checked=true;
  f.requestSubmit(); return !!box })()`);
const hadClass = await fill("rana@demo.test", "Rana Haddad");
await wait(2500);
let body = await text();
check("create account: success notice", body.includes("Account created for Rana Haddad"), (await path()).slice(0, 160));
check("create account: listed as teacher", body.includes("Rana Haddad"));
check("create account: class assigned", !hadClass || /Rana Haddad\s*\n?\s*1 assigned class/.test(body), hadClass ? "a class was ticked" : "no class to tick");

// 4. an address that already has an account gets an invitation instead
await fill("teacher@test.com", "Layla again");
await wait(2500);
body = await text();
check("existing account -> invitation, account untouched", body.includes("already has a NABTA account"), body.match(/(That address[^\n]*|[^\n]*could not[^\n]*)/)?.[0] ?? "");

// 5. a teacher account never enters the school portal, and sees no link to it
await b.login("teacher");
await b.go("/school");
check("teacher account: /school leads to the teacher workspace", (await path()).startsWith("/teacher"), await path());
await b.go("/school/subscription");
check("teacher account: subscription leads to the teacher workspace", (await path()).startsWith("/teacher"), await path());
check("teacher account: no school portal link", !/School portal/.test(await text()));

// 6. a student cannot open the portal
await b.login("student");
await b.go("/school");
check("student is sent away from /school", !(await path()).startsWith("/school"), await path());

// 7. the new teacher opens the email link and chooses a password
const svc = { apikey: "demo-service-key", authorization: "Bearer demo-service-key" };
const rows = await (await fetch("http://127.0.0.1:54999/rest/v1/profiles?select=id,role,display_name&display_name=eq.Rana%20Haddad", { headers: svc })).json();
const rana = rows[0];
check("new account is a teacher profile", rana?.role === "teacher", JSON.stringify(rows));
if (rana) {
  const b64 = (s) => Buffer.from(s).toString("base64url"), exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: rana.id, role: "authenticated", email: "rana@demo.test", exp, aud: "authenticated" }))}.demo`;
  await b.login(null);
  await b.go(`/auth/set-password#access_token=${token}&refresh_token=demo-${rana.id}&type=invite`, 2500);
  check("link tokens removed from address bar", !(await t("location.hash")).includes("access_token"));
  body = await text();
  check("set-password form shown for the new account", body.includes("Choose your password") && body.includes("rana@demo.test"));
  await b.shot(OUT + "set-password.png");
  await t(`(()=>{document.querySelector('[name=password]').value="a-long-pass-123";document.querySelector('[name=confirm]').value="a-long-pass-123";document.forms[0].requestSubmit()})()`);
  await wait(2500);
  check("after password: teacher workspace opens", (await path()).startsWith("/teacher"), await path());
}

// 8. owner signing in lands in the portal
await b.login(null);
await b.go("/teacher-login");
await t(`(()=>{const f=document.forms[0];f.querySelector('[type=email],[name=email]').value="owner@demo.test";f.querySelector('[type=password]').value="whatever-123";f.requestSubmit()})()`);
await wait(3000);
check("owner sign-in lands on /school", (await path()).startsWith("/school"), await path());

// 9. phone layout
await b.size(390, 844, 2);
await b.login("owner");
await b.go("/school/teachers");
check("phone: no horizontal overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.shot(OUT + "phone-teachers.png");

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
for (const r of results) console.log(r.join("  "));
