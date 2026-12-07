// Item 11: objectives are approved one by one after reading, never all at once.
// Browser check against the demo server, as the demo teacher, with invented data only.
// It adds teacher drafts (no AI call), then tries the approval form three ways.
// Usage: node scripts/verify/objective-review.mjs
import { fileURLToPath } from "node:url";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/objective-review/", import.meta.url));
const b = await browser();
const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name]); console.log(ok ? "PASS" : "FAIL", name, detail ? `| ${String(detail).slice(0, 200)}` : ""); };
const text = () => b.eval("document.body.innerText");
const settle = async () => { for (let i = 0; i < 60; i++) { await wait(250); if ((await b.eval("document.readyState")) === "complete") break; } await wait(1200); await b.frame(); };
const openAll = () => b.eval(`document.querySelectorAll("details").forEach((d) => d.open = true)`);

// The first lesson's objectives panel, found by its "add your own objective" form.
const inPanel = (body) => `(() => {
  const add = [...document.querySelectorAll("form")].find((f) => f.querySelector('input[name="statement"][placeholder]'));
  const panel = add?.parentElement;
  if (!panel) return "no panel";
  ${body}
})()`;
const addDraft = async (statement) => {
  await openAll();
  await b.eval(inPanel(`const input = add.querySelector('input[name="statement"]'); input.value = ${JSON.stringify(statement)}; add.requestSubmit(); return "sent";`));
  await settle();
};
const approvalForm = (body) => b.eval(inPanel(`const form = [...panel.querySelectorAll("form")].find((f) => f.querySelector('input[type="checkbox"][name="objectiveId"]'));
  if (!form) return "no form";
  ${body}`));

await b.size(1440, 1000);
await b.login("teacher", { locale: "en" });
await b.go("/teacher", 1500);
await openAll();
check("no 'approve all' button is left", !/Approve all/i.test(await text()));

const FIRST = "Students can name the three parts of a plant cell wall.";
await addDraft(FIRST);
await openAll();
check("a teacher draft was added", (await text()).includes(FIRST));
const boxes = await approvalForm(`return [...form.querySelectorAll('input[name="objectiveId"]')].map((c) => ({ checked: c.checked, label: c.closest("label").innerText }));`);
check("the review form lists the draft with its own checkbox", Array.isArray(boxes) && boxes.some((x) => x.label.includes(FIRST)), JSON.stringify(boxes).slice(0, 200));
check("every checkbox starts unticked", Array.isArray(boxes) && boxes.every((x) => !x.checked));
await b.shot(`${OUT}review-form-en.png`, { full: true });

// 1. Nothing ticked: nothing is approved.
await approvalForm(`form.requestSubmit(); return "sent";`);
await settle();
check("approving with nothing ticked is refused", /Tick each objective you have read/.test(await text()), decodeURIComponent(await b.eval("location.search")));

// 2. A tampered id (not this teacher's objective on this lesson) approves nothing.
await openAll();
await approvalForm(`form.querySelectorAll('input[name="objectiveId"]').forEach((c) => c.remove());
  const fake = document.createElement("input"); fake.type = "hidden"; fake.name = "objectiveId"; fake.value = "00000000-0000-4000-8000-000000000999"; form.append(fake);
  form.requestSubmit(); return "sent";`);
await settle();
check("an id that is not this lesson's objective approves nothing", /could not be approved/i.test(await text()));
await openAll();
const stillDraft = await approvalForm(`return [...form.querySelectorAll('input[name="objectiveId"]')].length;`);
check("the draft is still waiting for review", typeof stillDraft === "number" && stillDraft >= 1, String(stillDraft));

// 3. Two drafts, one ticked: only that one is approved.
const SECOND = "Students can explain why roots take in water from the soil.";
await addDraft(SECOND);
await openAll();
await approvalForm(`const box = [...form.querySelectorAll('input[name="objectiveId"]')].find((c) => c.closest("label").innerText.includes(${JSON.stringify(FIRST)}));
  box.checked = true; form.requestSubmit(); return "sent";`);
await settle();
check("the ticked objective is approved", /The objective you ticked is approved/.test(await text()));
await openAll();
const left = await approvalForm(`return [...form.querySelectorAll('input[name="objectiveId"]')].map((c) => c.closest("label").innerText);`);
check("the unticked draft stays a draft", Array.isArray(left) && left.some((l) => l.includes(SECOND)) && !left.some((l) => l.includes(FIRST)), JSON.stringify(left).slice(0, 200));

// Clean up the second draft through the app's own remove button, so later checks start the same.
await b.eval(`(() => { const area = [...document.querySelectorAll("textarea[name=statement]")].find((t) => t.value === ${JSON.stringify(SECOND)}); area?.closest("div.rounded-lg")?.querySelectorAll("form")[1]?.requestSubmit(); })()`);
await settle();

// Arabic: the review form reads right to left with its own wording.
await b.login("teacher", { locale: "ar" });
await b.go("/teacher", 1500);
await openAll();
await addDraft("يستطيع الطلاب تسمية أجزاء الزهرة.");
await openAll();
check("Arabic: the review form has its own heading and button", /الاعتماد بعد القراءة/.test(await text()) && /اعتماد الأهداف المحدَّدة/.test(await text()));
await b.eval(`[...document.querySelectorAll("legend")].find((l) => l.innerText.includes("الاعتماد بعد القراءة"))?.scrollIntoView({ block: "center" })`);
await wait(400);
await b.shot(`${OUT}review-form-ar.png`);

console.log("errors:", b.errors.length ? b.errors.join(" / ").slice(0, 400) : "none");
const failed = results.filter(([s]) => s === "FAIL").length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
await b.close();
process.exit(failed ? 1 : 0);
