// Rehearses the recording path of pitch/DEMO_SCRIPT_AXIS.md on the judge data, locally and with no AI call.
// Demo server started with DEMO_JUDGE=1 and without DEMO_AI: Axis runs on its fixed rules (RulesModel), so these
// screens are for checking the path and the buttons only, never for the video.
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/judge-rehearsal/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : String(detail).slice(0, 300)); if (!ok) failed++; };
const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");
const until = async (test, ms = 20000) => { for (let i = 0; i < ms / 250; i++) { if (await test()) return true; await b.frame(); await wait(250); } return false; };
const go = async (url) => { await b.go(url); await until(async () => !(await text()).includes("Loading NABTA")); };
const press = (label, scope = "document") => t(`(()=>{const btn=[...${scope}.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)}));if(!btn)return false;btn.click();return true})()`);

await b.size(1920, 1080);
await b.login("judge6");

// --- 1. The teacher's home: the flagged student --------------------------------------
await go("/teacher");
let page = await text();
check("home shows Yousef waiting in Grade 6 Maths", /Waiting for you[\s\S]*Yousef[\s\S]*Grade 6 Maths/.test(page), page.slice(0, 300));
await b.shot(OUT + "1-home.png");

// --- 2. Axis: the three classes ----------------------------------------------------------
await go("/teacher/agent");
const classes = await t(`Object.fromEntries([...document.querySelector('select[name=classroomId]').options].map(o => [o.textContent.trim(), o.value]))`);
check("Axis lists the three judge classes", ["Grade 6 Maths", "Grade 8 Science", "Grade 7 Science"].every((n) => Object.keys(classes).some((k) => k.startsWith(n))), JSON.stringify(classes));
const idOf = (name) => Object.entries(classes).find(([k]) => k.startsWith(name))?.[1];

async function run(name, shot) {
  await go("/teacher/agent");
  await t(`(()=>{const s=document.querySelector('select[name=classroomId]');s.value=${JSON.stringify(idOf(name))};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await press("Start the agent", "document.querySelector('select[name=classroomId]').form");
  await until(async () => (await t("location.pathname")).startsWith("/teacher/agent/"), 30000);
  // Wait until the run page stops changing.
  let last = "", same = 0;
  await until(async () => { const now = await text(); same = now === last && !now.includes("Not finished") ? same + 1 : 0; last = now; return same >= 3; }, 60000);
  await b.shot(OUT + shot, { full: true });
  return last;
}

// Grade 7 Science: one student answered, so it must stop and prepare nothing.
page = await run("Grade 7 Science", "2-grade7-stop.png");
check("Grade 7 Science: stops, prepares nothing", !page.includes("Approve and assign to the class"), page.match(/Finds the weak point[\s\S]{0,300}/)?.[0] ?? page.slice(0, 300));
console.log("   Grade 7 says:", (page.split("\n").find((l) => /answer|enough|evidence/i.test(l) && l.length > 30) ?? "").slice(0, 200));

// Grade 8 Science: practice is finished, so it compares.
page = await run("Grade 8 Science", "3-grade8-compare.png");
check("Grade 8 Science: compares before and after", /before|after|compare/i.test(page) && !page.includes("Approve and assign to the class"), page.slice(0, 300));
console.log("   Grade 8 says:", (page.split("\n").find((l) => /before|after|change/i.test(l) && l.length > 30) ?? "").slice(0, 200));

// Grade 6 Maths: a gap, so a draft that waits for the teacher.
page = await run("Grade 6 Maths", "4-grade6-draft.png");
const drafted = page.includes("Approve and assign to the class");
check("Grade 6 Maths: a draft with Approve and Set aside", drafted && page.includes("Set aside"), page.slice(0, 400));
check("the draft names comparing fractions", /compar\w* fractions/i.test(page), page.match(/objective[^\n]*/i)?.[0]);
if (drafted) {
  await press("Approve and assign to the class");
  const ok = await until(async () => (await text()).includes("You approved this practice and students have it."), 20000);
  check("approving assigns it to the class", ok, (await text()).slice(0, 300));
  await b.shot(OUT + "5-grade6-approved.png", { full: true });
}

// --- 3. The class plans ------------------------------------------------------------------
await go(`/teacher/classrooms/${idOf("Grade 6 Maths")}/plans`);
page = await text();
check("plans page: Yousef needs the teacher, Adam mastered", /Yousef[\s\S]*Needs your help/.test(page) && /Adam[\s\S]*mastered/.test(page), page.slice(0, 300));
await b.shot(OUT + "6-plans.png", { full: true });

await b.close();
console.log(failed ? `${failed} FAILED` : "ALL PASS", "| screenshots in", OUT);
process.exit(failed ? 1 : 0);
