// Screenshots of the screens the demo walks through, at desktop and phone width.
// Run against the demo server (DEMO_PLANS=1). Usage: node scripts/verify/redesign-shots.mjs <folder name>
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const label = process.argv[2] ?? "before";
const OUT = fileURLToPath(new URL(`./out/redesign/${label}/`, import.meta.url));
const CLASS = "a0000000-0000-4000-8000-000000000001";
const b = await browser();
const text = () => b.eval("document.body.innerText");
const ready = async () => { for (let i = 0; i < 120; i++) { if (!(await text()).includes("Loading NABTA")) return; await b.frame(); await wait(250); } };
const go = async (url) => { await b.go(url, 1500); await ready(); await wait(300); };

const SCREENS = [
  ["student", "student-home", "/student"],
  ["student", "student-plan", "/student/plan"],
  ["mariam", "student-step", "step"],
  ["teacher", "teacher-home", "/teacher"],
  ["teacher", "teacher-plans", `/teacher/classrooms/${CLASS}/plans`],
  ["teacher", "teacher-mastery", `/teacher/classrooms/${CLASS}/mastery`],
  ["teacher", "teacher-class", `/teacher/classrooms/${CLASS}`],
  ["teacher", "teacher-agent", "/teacher/agent"],
];

for (const [w, h, scale, tag] of [[1440, 1000, 1, "desktop"], [390, 844, 2, "phone"]]) {
  await b.size(w, h, scale);
  for (const [user, name, url] of SCREENS) {
    await b.login(user);
    if (url === "step") {
      await go("/student/plan");
      const href = await b.eval("document.querySelector('a[href^=\"/student/plan/\"]')?.getAttribute('href') ?? null");
      if (!href) { console.log("no step link for", user); continue; }
      await go(href);
    } else await go(url);
    await b.shot(`${OUT}${name}-${tag}.png`, { full: true });
    console.log("shot", name, tag, await b.eval("location.pathname"));
  }
}
console.log("errors:", b.errors.length ? b.errors.join(" / ").slice(0, 400) : "none");
await b.close();
