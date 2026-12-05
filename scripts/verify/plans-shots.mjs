// Phase B in the browser, against the local demo backend (invented data) with DEMO_AI=fake:
// the "model" is a local endpoint that returns an invented bank, so no paid call is made.
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/plans/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const CLASS = "a0000000-0000-4000-8000-000000000001";
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);
const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");
const path = () => t("location.pathname + location.search");
const until = async (test, ms = 20000) => { for (let i = 0; i < ms / 250; i++) { if (await test()) return true; await wait(250); } return false; };
const submitButton = (label) => t(`(()=>{const btn=[...document.querySelectorAll('button[type=submit]')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)}));if(!btn)return false;btn.click();return true})()`);

await b.size(1440, 1000);
await b.login("teacher");
await b.go(`/teacher/classrooms/${CLASS}`);
check("class page links to individual plans", await t(`!![...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Individual plans')`));

// Mastery map: the lesson with Adam's gap shows its bank status.
await b.go(`/teacher/classrooms/${CLASS}/mastery`);
const foodHref = await t(`[...document.querySelectorAll('nav[aria-label=Lessons] a')].find(a=>a.textContent==='How plants make food')?.getAttribute('href')`);
await b.go(foodHref);
let page = await text();
check("objective card shows its practice bank as not written", page.includes("Practice bank:") && page.includes("Not written"));
const bankHref = await t(`[...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Write it')?.getAttribute('href')`);
check("card links to the bank page", Boolean(bankHref), String(bankHref));

// Plans before any bank: Food chains and How plants make food are waiting.
await b.go(`/teacher/classrooms/${CLASS}/plans`);
page = await text();
check("plans page lists objectives waiting for a bank", page.includes("Waiting for a practice bank") && page.includes("No plans yet"));

// Write the bank (fake model), read it, approve it.
await b.go(bankHref);
page = await text();
check("bank page lists the mistakes the diagnostic found", page.includes("Mistakes the class diagnostic found") && page.includes("Thinks a plant gets its food from the soil through its roots."));
await b.shot(OUT + "bank-empty.png", { full: true });
check("write button clicked", await submitButton("Write the practice bank"));
check("the bank is written", await until(async () => (await path()).includes("notice=written")), await path());
await wait(600);
page = await text();
check("draft bank shows another way in and a worked example", page.includes("Another way in") && page.includes("Worked example") && page.includes("Draft, not used by plans yet"));
check("6 practice and 6 check questions", page.includes("Practice (6)") && page.includes("Mastery check (6)"));
check("the hint is matched to the class's mistake", page.includes("Hints for each mistake") && page.includes("Roots bring water and minerals"));
check("no web address from the model on the page", !/www\.|https?:\/\/(?!127)/.test(page.replace(/https:\/\/\s*$/m, "")));

// Teacher materials, including a refused link.
await t(`(()=>{document.querySelector('#note').value='Watch the class video before the practice.';document.querySelector('#link').value='http://not-secure.test';})()`);
await submitButton("Save materials");
check("an http link is refused", await until(async () => (await path()).includes("error=")), await path());
await t(`(()=>{document.querySelector('#note').value='Watch the class video before the practice.';document.querySelector('#link').value='https://example.org/plants-video';})()`);
await submitButton("Save materials");
check("materials are saved", await until(async () => (await path()).includes("notice=materials")), await path());

await submitButton("Approve the bank");
check("the bank is approved", await until(async () => (await path()).includes("notice=approved")), await path());
await wait(500);
page = await text();
check("approved bank offers no rewrite, only return to draft", !page.includes("Write it again") && page.includes("Return to draft to change it"));
await b.shot(OUT + "bank-approved.png", { full: true });

// Build plans.
await b.go(`/teacher/classrooms/${CLASS}/plans`);
await submitButton("Build the plans");
check("plans are built", await until(async () => (await path()).includes("built=")), await path());
await wait(600);
page = await text();
check("2 new plans, 2 steps added", page.includes("2 new plans, 2 steps added."), page.slice(0, 600));
check("Adam's plan shows his mistake and the hint he gets", /Adam[\s\S]*Their mistake: Thinks a plant gets its food from the soil through its roots\.[\s\S]*Hint they get: Roots bring water/.test(page));
check("Yousef's plan starts from developing at 67%", /Yousef[\s\S]*Started developing at 67%/.test(page));
check("Salma has no plan", !/\nSalma\n/.test(page));
check("Food chains still waits for a bank", page.includes("Waiting for a practice bank") && page.includes("Food chains"));
await b.shot(OUT + "plans.png", { full: true });

await submitButton("Update the plans");
check("building again adds nothing", await until(async () => (await text()).includes("Every plan is already up to date.")));

// The bank in use cannot go back to draft.
await b.go(bankHref);
await submitButton("Return to draft");
await until(async () => (await path()).includes("error="));
check("a bank in use stays approved", (await text()).includes("Students are working on this bank"));

// Phone.
await b.size(390, 844, 2);
await b.go(`/teacher/classrooms/${CLASS}/plans`);
check("phone: plans page does not overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.shot(OUT + "plans-phone.png", { full: true });
await b.go(bankHref);
check("phone: bank page does not overflow", await t("document.documentElement.scrollWidth <= innerWidth"));

// Who may see what.
await b.size(1440, 1000);
await b.login("student");
await b.go(bankHref);
check("a student cannot open a bank (it holds the answers)", !(await text()).includes("Mastery check"));
await b.go(`/teacher/classrooms/${CLASS}/plans`);
check("a student cannot open the class plans", !(await text()).includes("Individual plans"));

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
for (const r of results) console.log(r.join("  "));
console.log(`\n${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
