// Screens added for the enterprise readiness work (2026-12-06), desktop and phone, plus text checks.
// Run against the demo server. Usage: node scripts/verify/enterprise-shots.mjs
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/enterprise/", import.meta.url));
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const b = await browser();
const text = () => b.eval("document.body.innerText");
const ready = async () => { for (let i = 0; i < 120; i++) { if (!(await text()).includes("Loading NABTA")) return; await b.frame(); await wait(250); } };
const go = async (url) => { await b.go(url, 1500); await ready(); await wait(300); };

const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);

const SCREENS = [
  [null, "help", "/help"],
  ["owner", "school-overview", `/school?school=${SCHOOL}`],
  ["owner", "school-analytics", `/school/analytics?school=${SCHOOL}`],
  ["owner", "school-axis", `/school/axis?school=${SCHOOL}`],
  ["owner", "school-invitations", `/school/invitations?school=${SCHOOL}`],
  ["teacher", "teacher-home", "/teacher"],
  [null, "pricing", "/pricing"],
  [null, "student-data", "/student-data"],
];

for (const [w, h, scale, tag] of [[1440, 1000, 1, "desktop"], [390, 844, 2, "phone"]]) {
  await b.size(w, h, scale);
  for (const [user, name, url] of SCREENS) {
    await b.login(user);
    await go(url);
    await b.shot(`${OUT}${name}-${tag}.png`, { full: true });
    if (tag === "desktop") {
      const body = await text();
      if (name === "help") check("help: four guides and the limits section", ["For school leaders", "For teachers", "NABTA Axis", "For students", "What NABTA does not do yet"].every((s) => body.includes(s)));
      if (name === "school-overview") check("school overview: setup checklist with Scale steps", body.includes("School setup") && body.includes("A follow-up result is measured"), body.match(/(\d+) of (\d+) done/)?.[0] ?? "no checklist");
      if (name === "school-analytics") {
        check("analytics: adoption and impact shown on Scale", body.includes("Adoption and impact") && body.includes("Teachers using NABTA"));
        check("analytics: says what is not measured", body.includes("Not measured: sign-ins"));
        check("analytics: class trend table", body.includes("Active students by class"));
      }
      if (name === "school-axis") check("axis: no 'weakest class comes first' ranking text", !body.includes("The weakest class comes first") && body.includes("in name order"));
      if (name === "teacher-home") check("teacher: checklist hidden once every step is done, or shown with steps", body.includes("Getting started") ? body.includes("done") : true, body.includes("Getting started") ? "shown" : "hidden (all done)");
      if (name === "pricing") {
        check("pricing: no priority support or custom onboarding", !/Priority support|Custom onboarding/.test(body));
        check("pricing: FAQ matches the school portal checkout", body.includes("pays inside the school portal"));
      }
      if (name === "student-data") check("student data: owners see each student's record", body.includes("including each student's lessons and challenge scores"));
    }
    console.log("shot", name, tag);
  }
}

// CSV preview: pick a file in the browser and read the preview. Nothing is submitted.
await b.size(1440, 1000, 1);
await b.login("owner");
await go(`/school/invitations?school=${SCHOOL}`);
const csv = "name,email,grade\nAmal,amal@demo.test,8\nBadr,BADR@demo.test,8\nAmal again,amal@demo.test,8\nBroken,not-an-email@,7\n";
const preview = await b.eval(`(async () => {
  const input = document.querySelector('input[name="file"]');
  const dt = new DataTransfer();
  dt.items.add(new File([${JSON.stringify(csv)}], "class.csv", { type: "text/csv" }));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 600));
  return document.getElementById("csv-preview").innerText;
})()`);
check("csv preview: 3 unique addresses, 1 repeat removed", /3 addresses found in 5 lines, 1 repeated one removed/.test(preview), preview.split("\n")[0]);
check("csv preview: flags the broken address", /1 looks wrong and will be skipped: not-an-email@/.test(preview));
check("csv preview: says names and grades are not imported", preview.includes("Names and grades in the file are not imported"));
await b.shot(`${OUT}school-invitations-csv-desktop.png`, { full: true });

console.log("errors:", b.errors.length ? b.errors.join(" / ").slice(0, 400) : "none");
let failed = 0;
for (const [s, name, detail] of results) { if (s === "FAIL") failed++; console.log(`${s}  ${name}${detail ? `  (${detail})` : ""}`); }
console.log(`\n${results.length - failed} of ${results.length} passed`);
writeFileSync(`${OUT}results.txt`, results.map((r) => r.join("  ")).join("\n"));
await b.close();
process.exit(failed ? 1 : 0);
