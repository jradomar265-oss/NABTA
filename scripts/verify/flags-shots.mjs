// Phase D in the browser: the teacher's flags, Axis reading the plans, and resolving a flag.
// Demo server started with DEMO_PLANS=1 and without DEMO_AI (Axis runs on its fixed rules, no AI call).
// Starting data: Adam mastered "How plants make food"; Yousef missed both checks on it.
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/flags/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const CLASS = "a0000000-0000-4000-8000-000000000001";
const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name, detail]); console.log(ok ? "PASS" : "FAIL", name, ok ? "" : String(detail).slice(0, 200)); };
const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");
const until = async (test, ms = 20000) => { for (let i = 0; i < ms / 250; i++) { if (await test()) return true; await b.frame(); await wait(250); } return false; };
const go = async (url) => { await b.go(url); await until(async () => !(await text()).includes("Loading NABTA")); };
const press = (label, scope = "document") => t(`(()=>{const btn=[...${scope}.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)}));if(!btn)return false;btn.click();return true})()`);

await b.size(1440, 1000);
await b.login("teacher");

// --- Overview -------------------------------------------------------------------
await go("/teacher");
let page = await text();
check("the headline says a student needs the teacher", page.includes("1 student needs your help"), page.slice(0, 200));
check("the flag names the student, the class and the objective",
  /Waiting for you[\s\S]*Yousef[\s\S]*Grade 8 Science[\s\S]*Explain what a plant needs to make its own food\./.test(page));
check("it shows the practice and when it began waiting", /Practice: 0 of \d+ right · waiting since \d/.test(page), page.match(/Practice:[^\n]*/)?.[0]);
check("Adam (mastered on his own) is not flagged", !/Waiting for you[\s\S]*Adam/.test(page.split("Lessons")[0]));
await t("document.querySelector('#flags')?.scrollIntoView()");
await b.shot(OUT + "overview-flag.png");

// --- The plans page -------------------------------------------------------------
await go(`/teacher/classrooms/${CLASS}/plans`);
page = await text();
check("the plans page shows Yousef waiting since a date", /Yousef[\s\S]*Needs your help[\s\S]*Waiting for you since \d/.test(page));
check("and Adam mastered in a check", /Adam[\s\S]*mastered in check round 1/.test(page));
await b.shot(OUT + "plans-flag.png", { full: true });

// --- Axis reads the plans -------------------------------------------------------
await go("/teacher/agent");
await t(`(()=>{const s=document.querySelector('select[name=classroomId]');const o=[...s.options].find(x=>x.value===${JSON.stringify(CLASS)});s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
await press("Start the agent", "document.querySelector('select[name=classroomId]').form");
await until(async () => (await t("location.pathname")).startsWith("/teacher/agent/") && (await text()).includes("Individual plans in this class"), 40000);
page = await text();
check("Axis ran and its result shows the class's plans", page.includes("Individual plans in this class"), page.slice(0, 400));
check("with the counts, and 1 student waiting for the teacher",
  /Students with a plan\s*3[\s\S]*Objectives mastered\s*1[\s\S]*Waiting for you\s*1/.test(page), page.match(/Individual plans in this class[\s\S]{0,260}/)?.[0]);
check("its read step mentions the plans", /Own plans: 3 students, 1 objective mastered, 1 waiting for you\./.test(page), page.match(/students answered[^\n]*/)?.[0]);
check("Axis still says it reads no names", page.includes("without student names"));
await b.shot(OUT + "axis-plans.png", { full: true });

// --- Resolving the flag ----------------------------------------------------------
await go("/teacher");
await press("We went through it", "document.querySelector('#flags')");
await until(async () => (await text()).includes("Marked as mastered"));
page = await text();
check("resolving confirms, and the flag is gone", page.includes("Marked as mastered") && !page.includes("Waiting for you\n"), page.slice(0, 300));
check("the headline no longer asks for help", !page.includes("needs your help"));
await go(`/teacher/classrooms/${CLASS}/plans`);
check("the plans page says mastered after going through it", /Yousef[\s\S]*mastered after going through it with you/.test(await text()));

await b.login("student");
await go("/student/plan");
page = await text();
check("Yousef sees it mastered and his next objective started",
  /Working on it[\s\S]*Explain how energy moves/.test(page) && /Mastered[\s\S]*Explain what a plant needs/.test(page), page.slice(0, 500));
await b.shot(OUT + "student-after.png", { full: true });

// --- Phone and other teachers -------------------------------------------------------
await b.size(390, 844, 2);
await b.login("teacher");
await go("/teacher");
check("phone: overview does not overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.size(1440, 1000);
await b.login("mariam");
await go(`/teacher/classrooms/${CLASS}/plans`);
check("a student cannot open the class plans", !(await text()).includes("Individual plans"));

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
for (const r of results) console.log(r.join("  "));
console.log(`\n${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
