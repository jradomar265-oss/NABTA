// Question text keeps its own reading direction in the Arabic interface, so "<" is not shown as ">".
// Run on a fresh demo server (demo.mjs): node --experimental-strip-types scripts/verify/text-direction.mjs
// Turns the local demo challenge "Life in the soil" into two comparison questions.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isolate, optionDir, textDir } from "../../src/i18n/text-dir.ts";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/text-direction/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const id = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(ok ? "PASS" : "FAIL", name, ok ? "" : detail); };

const EN = "Which symbol makes this true? 3/8 __ 1/2", AR = "أي رمز يجعل العبارة صحيحة؟ 3/8 __ 1/2";
check("English text is ltr, Arabic is rtl", textDir(EN) === "ltr" && textDir(AR) === "rtl");
check("a leading number does not decide", textDir("3/5, because 5 is greater") === "ltr" && textDir("3/5 لأن 5 أكبر") === "rtl");
check("a lone symbol follows its question", optionDir("<", EN) === "ltr" && optionDir("<", AR) === "rtl");
check("an option with letters keeps its own direction", optionDir("None of these", AR) === "ltr" && optionDir("صح", EN) === "rtl");
check("empty text uses the fallback", textDir("") === "ltr" && textDir(null, "rtl") === "rtl");
check("isolate wraps the text and nothing else", isolate("<", "ltr") === "⁦<⁩" && isolate("<", "rtl") === "⁧<⁩");

const rest = async (path, body) => {
  const r = await fetch(`http://127.0.0.1:54999/rest/v1/${path}`, { method: "PATCH", body: JSON.stringify(body), headers: { apikey: "demo-service-key", authorization: "Bearer demo-service-key", "content-type": "application/json", prefer: "return=representation" } });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
};
await rest(`questions?id=eq.${id(311)}`, { prompt: EN, kind: "multiple_choice", options: [">", "=", "<", "None of these"] });
await rest(`questions?id=eq.${id(312)}`, { prompt: AR, kind: "multiple_choice", options: [">", "=", "<", "لا شيء مما سبق"] });
await rest(`answer_keys?question_id=eq.${id(311)}`, { correct_index: 2, explanation: "1/2 = 4/8, so 3/8 < 1/2.", option_misconceptions: null });
await rest(`answer_keys?question_id=eq.${id(312)}`, { correct_index: 2, explanation: "لأن 1/2 = 4/8، إذن 3/8 < 1/2.", option_misconceptions: null });

const b = await browser();
try {
  const until = async (test) => { for (let i = 0; i < 240; i++) { if (await test()) return true; await b.frame(); await wait(250); } return false; };
  await b.size(1200, 1000);
  await b.login("student", { locale: "ar" });
  await b.go(`/student/quest/${id(308)}`);
  check("the challenge opens in the Arabic interface", await until(() => b.eval(`document.documentElement.dir === "rtl" && !!document.querySelector(".answer")`)), await b.eval("document.body.innerText.slice(0,300)"));
  // The direction the browser really uses for a text: only "rtl" mirrors the symbols.
  const dirs = await b.eval(`[...document.querySelectorAll("fieldset")].filter(f => f.querySelector(".answer")).map(f => ({ prompt: getComputedStyle(f.querySelector("legend > span:last-child")).direction, options: [...f.querySelectorAll(".answer > span:last-child")].map(s => getComputedStyle(s).direction) }))`);
  check("English question: the prompt and all options are ltr", dirs[0]?.prompt === "ltr" && dirs[0].options.every((d) => d === "ltr"), JSON.stringify(dirs));
  check("Arabic question: the prompt and all options are rtl", dirs[1]?.prompt === "rtl" && dirs[1].options.every((d) => d === "rtl"), JSON.stringify(dirs));
  await b.eval(`document.querySelector(".answer").scrollIntoView({ block: "center" })`);
  await b.shot(`${OUT}student-question.png`);

  for (const q of [311, 312]) await b.eval(`document.querySelector('input[name="choice_${id(q)}"][value="2"]').click()`);
  await b.eval(`document.querySelector('form:has(.answer) ol li:last-child button').click()`);
  await wait(500);
  await b.eval(`document.querySelector('form:has(.answer) button[type=submit]').click()`);
  check("the answers are submitted", await until(() => b.eval(`location.search.includes("submitted")`)), await b.eval("location.href"));
  await until(() => b.eval(`!document.querySelector(".answer") && document.body.innerText.includes("3/8 < 1/2")`));
  const marks = await b.eval(`[...document.querySelectorAll("span[dir]")].filter(s => s.textContent === "<").map(s => getComputedStyle(s).direction)`);
  check("results: each chosen symbol follows its question", JSON.stringify(marks) === '["ltr","rtl"]', JSON.stringify(marks));
  await b.shot(`${OUT}student-results.png`, { full: true });

  await b.login("teacher", { locale: "ar" });
  await b.go("/teacher");
  const editor = await until(() => b.eval(`!!document.querySelector('input[name=questionId][value="${id(311)}"]')`));
  const t = editor && await b.eval(`(() => { const f = [...document.querySelectorAll("form")].find(f => f.elements.questionId?.value === "${id(311)}" && f.elements.prompt); for (let d = f; d; d = d.parentElement) if (d.tagName === "DETAILS") d.open = true; f.scrollIntoView({ block: "center" }); return { prompt: f.elements.prompt.dir, options: f.elements.options.dir, pick: f.elements.correctIndex.selectedOptions[0].text }; })()`);
  check("teacher editor: the question and its options are ltr", t?.prompt === "ltr" && t?.options === "ltr" && t?.pick.includes("⁦<⁩"), JSON.stringify(t));
  await b.shot(`${OUT}teacher-editor.png`);
  check("no page errors", b.errors.length === 0, b.errors.join("\n").slice(0, 500));
} finally { await b.close(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
