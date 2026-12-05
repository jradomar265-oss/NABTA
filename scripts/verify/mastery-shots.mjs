// Mastery map page against the local demo backend (invented data).
import { fileURLToPath } from "node:url";
import { browser } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/mastery/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const CLASS = "a0000000-0000-4000-8000-000000000001";
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);
const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");

await b.size(1440, 1000);
await b.login("teacher");
await b.go(`/teacher/classrooms/${CLASS}`);
check("class page links to the mastery map", await t(`!![...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Mastery map')`));
await b.go(`/teacher/classrooms/${CLASS}/mastery`);
const opened = await t(`document.querySelector('nav[aria-label=Lessons] [aria-current=page]')?.textContent`); check("opens the most recently answered lesson (the seed answers Life in the soil last)", opened === "Life in the soil", String(opened));
const href = await t(`[...document.querySelectorAll('nav[aria-label=Lessons] a')].find(a=>a.textContent==='How plants make food')?.getAttribute('href')`);
if (href) await b.go(href);
let page = await text();
check("map shows each status", ["Mastered", "Developing", "Gap"].every((word) => page.includes(word)), page.slice(0, 300));
check("Adam (1 of 3) shows a gap", /Adam[\s\S]{0,80}Gap/.test(page));
check("repeated mistake is named for Adam", page.includes("Repeated mistake: Thinks a plant gets its food from the soil through its roots."));
check("common mistake shown on the objective", page.includes("Common mistake"));
check("students with no answers are listed as not answered", page.includes("Not answered"));
await b.shot(OUT + "desktop.png", { full: true });

await b.go(`/teacher`);
check("teacher studio still loads", (await t("document.body.innerText")).length > 200);

await b.size(390, 844, 2);
await b.go(`/teacher/classrooms/${CLASS}/mastery`);
check("phone: page does not overflow (table scrolls inside its box)", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.shot(OUT + "phone.png", { full: true });

await b.login("student");
await b.go(`/teacher/classrooms/${CLASS}/mastery`);
check("a student cannot open the map", !(await t("location.pathname")).includes("/mastery") || !(await text()).includes("Mastery map"));

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
for (const r of results) console.log(r.join("  "));
