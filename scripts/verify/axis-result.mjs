// Saving an Axis before/after result from the run page, in the browser.
// Demo server started with DEMO_AXIS_RESULT=1 (see axis-result-fixture.mjs). No AI call.
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";
import { AXIS_RESULT_PRACTICE as PRACTICE, AXIS_RESULT_RUN as RUN } from "./axis-result-fixture.mjs";

const OUT = fileURLToPath(new URL("./out/axis-result/", import.meta.url));
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name]); console.log(ok ? "PASS" : "FAIL", name, ok ? "" : String(detail).slice(0, 300)); };
const b = await browser();
const t = (e) => b.eval(e);
const text = () => t("document.body.innerText");
const until = async (test, ms = 20000) => { for (let i = 0; i < ms / 250; i++) { if (await test()) return true; await b.frame(); await wait(250); } return false; };
const go = async (url) => { await b.go(url); await until(async () => !(await text()).includes("Loading NABTA")); };
const press = (label) => t(`(()=>{const btn=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)}));if(!btn)return false;btn.click();return true})()`);
/** The saved evaluations, read from the demo backend with its service key (local only). */
const evaluations = async () => (await fetch(`http://127.0.0.1:54999/rest/v1/intervention_evaluations?select=comparable,baseline_average,followup_average,evidence&intervention_id=eq.${PRACTICE}`,
  { headers: { apikey: "demo-service-key", authorization: "Bearer demo-service-key" } })).json();
const PAGE = `/teacher/agent/${RUN}`;

await b.size(1440, 1000);
await b.login("teacher");
await go(PAGE);
let page = await text();
check("the run page shows the result with both checks", /First check[\s\S]*\d+%[\s\S]*Follow-up[\s\S]*\d+%/.test(page), page.slice(0, 600));
check("it offers to save the result", page.includes("Save this result and close the practice"));
check("and says the saved figures are counted at that moment", page.includes("Saving counts the answers as they are at that moment"));
check("nothing is saved before the teacher clicks", (await evaluations()).length === 0);
await b.shot(OUT + "before-save.png", { full: true });

check("the save button can be pressed", await press("Save this result and close the practice"));
await until(async () => (await text()).includes("Result saved with the practice"), 30000);
page = await text();
check("saving confirms, and says it does not prove the cause", page.includes("Result saved with the practice") && page.includes("does not prove what caused the change"), page.slice(0, 600));
check("the page now says when it was saved", /Result saved on \d/.test(page));
check("and no longer offers to save again", !page.includes("Save this result and close the practice"));
const saved = await evaluations();
// save_intervention_evaluation refuses any payload whose causalClaim is not false, so a stored row has none.
check("one evaluation is stored, with no causal claim", Array.isArray(saved) && saved.length === 1 && saved[0].evidence?.causalClaim !== true, JSON.stringify(saved).slice(0, 300));
check("its figures come from the stored answers", saved.length === 1 && saved[0].baseline_average !== null && saved[0].followup_average !== null, JSON.stringify(saved));
await b.shot(OUT + "after-save.png", { full: true });

await go(PAGE);
check("after reloading, it stays saved and is not offered twice", /Result saved on \d/.test(await text()) && !(await text()).includes("Save this result"));
await go(`/teacher/interventions/${PRACTICE}`);
check("the practice page opens for the teacher", !(await text()).includes("could not be found") && (await text()).includes("Practice: what a plant needs"));

// Arabic interface, the same saved state.
await b.login("teacher", { locale: "ar" });
await go(PAGE);
page = await text();
check("Arabic: the saved state is in Arabic", page.includes("حُفظت النتيجة في"), page.slice(0, 400));
check("Arabic: right to left", (await t("document.documentElement.dir")) === "rtl");
await b.shot(OUT + "after-save-ar.png", { full: true });

// Phone, and someone who does not own the run.
await b.size(390, 844, 2);
await b.login("teacher");
await go(PAGE);
check("phone: the run page does not overflow", await t("document.documentElement.scrollWidth <= innerWidth"));
await b.size(1440, 1000);
await b.login("teacher2");
await go(PAGE);
check("another teacher cannot open this run", !(await text()).includes("Result saved on"));
check("still exactly one evaluation", (await evaluations()).length === 1);

check("no page errors", b.errors.length === 0, b.errors.join(" / ").slice(0, 300));
await b.close();
const passed = results.filter((r) => r[0] === "PASS").length;
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
