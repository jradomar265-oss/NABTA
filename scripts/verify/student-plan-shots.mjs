// Phase C in the browser: a student works through their plan. Local demo backend, DEMO_AI=fake.
// Run after plans-shots.mjs on the same demo server: that test approves the bank and builds the plans.
// In the invented bank, the right answer is always "Carbon dioxide from the air".
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/student-plan/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const CLASS = "a0000000-0000-4000-8000-000000000001";
const RIGHT = "Carbon dioxide from the air", WRONG = "Oxygen it breathes in";
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);
const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");
const path = () => t("location.pathname + location.search");
const until = async (test, ms = 15000) => { for (let i = 0; i < ms / 250; i++) { if (await test()) return true; await wait(250); } return false; };
const pick = (label) => t(`(()=>{const l=[...document.querySelectorAll('form label')].find(x=>x.textContent.includes(${JSON.stringify(label)}));if(!l)return false;l.querySelector('input').click();return true})()`);
const press = (label) => t(`(()=>{const btn=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)}));if(!btn)return false;btn.click();return true})()`);
const go = async (url) => {
  await b.go(url);
  await until(async () => { if (!(await text()).includes("Loading NABTA")) return true; await b.frame(); return false; });
};
const promptText = () => t(`document.querySelector('#practice-prompt')?.textContent ?? ''`);

/** Answers practice questions until the check opens or the limit is reached. Returns the number answered. */
async function practise(label, limit) {
  for (let i = 1; i <= limit; i++) {
    const before = await promptText();
    await pick(label);
    await press("Check my answer");
    await until(async () => (await text()).includes("Next question"));
    if ((await text()).includes("Take the mastery check") && i >= 4) return i;
    await press("Next question");
    await until(async () => (await promptText()) && (await promptText()) !== before);
  }
  return limit;
}

async function takeCheck(stepUrl, label) {
  await go(`${stepUrl}?check=1`);
  for (let i = 0; i < 3; i++) await t(`(()=>{const f=[...document.querySelectorAll('fieldset')][${i}];const l=[...f.querySelectorAll('label')].find(x=>x.textContent.includes(${JSON.stringify(label)}));l.querySelector('input').click()})()`);
  await press("Send my answers");
  await until(async () => /of 3\.|Mastered\./.test(await text()));
  return text();
}

await b.size(1440, 1000);

// --- Adam: a gap with a repeated mistake; he masters it -------------------------
await b.login("adam");
await go("/student");
check("the student nav links to My plan", await t(`!![...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='My plan')`));
await go("/student/plan");
let page = await text();
check("Adam's plan shows the objective he is working on", page.includes("Working on it") && page.includes("Explain what a plant needs to make its own food."));
const stepUrl = await t(`[...document.querySelectorAll('a')].find(a=>a.getAttribute('href')?.startsWith('/student/plan/'))?.getAttribute('href')`);
await go(stepUrl);
page = await text();
check("the step shows another way to see it", page.includes("Another way to see it") && page.includes("small kitchen"));
check("the tip is written for Adam's own mistake", page.includes("A tip for you") && page.includes("Roots bring water and minerals"));
check("the teacher's note and link are there", page.includes("Watch the class video before the practice.") && page.includes("Open the link from your teacher"));
check("practice starts easy, and says when the check opens", /practice · easy/i.test(page) && page.includes("The mastery check opens once"), page.match(/practice[^\n]{0,30}/i)?.[0]);
check("the page holds no answer before Adam answers", !(await t("document.documentElement.outerHTML")).includes("correct_index"));
await b.shot(OUT + "step-desktop.png", { full: true });

// One wrong answer, to see the feedback.
await pick(WRONG);
await press("Check my answer");
await until(async () => (await text()).includes("Not this time."));
page = await text();
check("a wrong answer shows the right one and why", page.includes("Not this time.") && page.includes("Right answer") && page.includes("Leaves take in carbon dioxide"));
await b.shot(OUT + "feedback.png");
await press("Next question");
await until(async () => !(await text()).includes("Not this time."));
const answered = await practise(RIGHT, 8);
check("right answers lead to the mastery check", (await text()).includes("Take the mastery check"), `after ${answered} more`);

page = await takeCheck(stepUrl, RIGHT);
check("the check asked 3 new questions and 3 of 3 is mastery", page.includes("Mastered. Well done."), page.slice(0, 400));
await b.shot(OUT + "check-passed.png", { full: true });
await go("/student/plan");
check("the plan lists it as mastered", (await text()).includes("Mastered"));

// The buddy, focused on the plan step (Yousef still has his step open).
// --- Yousef: keeps missing, fails both checks, and his teacher is told -------------
await b.login("student");
await go("/student/plan");
const yStep = await t(`[...document.querySelectorAll('a')].find(a=>a.getAttribute('href')?.startsWith('/student/plan/'))?.getAttribute('href')`);
await go(yStep);
check("Yousef has no repeated mistake, so no personal tip", !(await text()).includes("A tip for you"));
await t(`document.querySelector('#buddy-question').value='Why do roots not feed the plant?'`);
await press("Ask");
await until(async () => (await text()).includes("Fake buddy"));
page = await text();
check("the buddy answers on the plan step, focused on its objective",
  page.includes("Fake buddy, focused on your plan's objective") && (await path()).startsWith(yStep), page.match(/\(Fake buddy[^)]*\)/)?.[0]);

await go(yStep);
await practise(WRONG, 8);
page = await takeCheck(yStep, WRONG);
check("0 of 3 in round 1: not yet, practise again", page.includes("Not yet: practise a little more"), page.slice(0, 300));
await go(yStep);
check("round 2 waits for more practice", (await text()).includes("Round 2 opens after"));
await practise(WRONG, 6);
page = await takeCheck(yStep, WRONG);
check("a second miss hands it to the teacher, kindly", page.includes("Your teacher will go through this with you."), (await path()) + " " + page.slice(0, 600));
await go("/student/plan");
page = await text();
check("the plan shows it is with the teacher", page.includes("With your teacher"), (await path()) + " " + page.slice(0, 300));

// Phone.
await b.size(390, 844, 2);
await go("/student/plan");
check("phone: My plan does not overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.shot(OUT + "plan-phone.png", { full: true });
await go(yStep);
check("phone: the step page does not overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.shot(OUT + "step-phone.png", { full: true });

// Others.
await b.size(1440, 1000);
await b.login("salma");
await go(stepUrl);
check("Salma cannot open Adam's step", !(await text()).includes("Another way to see it"));
await go("/student/plan");
page = await text();
check("Salma (mastered everything) sees an empty plan", page.includes("Nothing to work on right now"), (await path()) + " " + page.slice(0, 300));

await b.login("teacher");
await go(`/teacher/classrooms/${CLASS}/plans`);
page = await text();
check("the teacher sees Adam mastered it", /Adam[\s\S]*Mastered[\s\S]*mastered in check round 1/.test(page), (await path()) + " " + page.slice(0, 300));
check("the teacher sees Yousef needs help", /Yousef[\s\S]*Needs your help[\s\S]*missed both mastery checks/.test(page));
await b.shot(OUT + "teacher-progress.png", { full: true });

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
for (const r of results) console.log(r.join("  "));
console.log(`\n${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
