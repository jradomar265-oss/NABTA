// Bilingual check (2026-12-06): key screens in English and Arabic, desktop and phone, plus the
// language default, switching and persistence. Run against the demo server.
// Usage: node scripts/verify/i18n-shots.mjs [--only=name,name] [--size=desktop|phone] [--locale=en|ar]
// A whole run is long, and headless Edge can stop capturing late in a long session, so the run
// can be split by size and language (each part starts a fresh browser and writes its own results).
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { browser, wait } from "./cdp.mjs";

const OUT = fileURLToPath(new URL("./out/i18n/", import.meta.url));
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const CLASS = "a0000000-0000-4000-8000-000000000001";
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = arg("only")?.split(",");
const sizeFilter = arg("size"), localeFilter = arg("locale");
const part = [sizeFilter, localeFilter].filter(Boolean).join("-") || "all";
const b = await browser();
/** A full-page capture can fail on a tall page late in a session: retry, then keep the visible part. */
const shot = async (file) => {
  for (const full of [true, true, false]) {
    try { await b.shot(file, { full }); return full ? "" : " (viewport only)"; } catch { await wait(1000); await b.frame(); }
  }
  return " (no screenshot)";
};
const text = () => b.eval("document.body.innerText");
const ready = async () => { for (let i = 0; i < 120; i++) { const t = await text(); if (!t.includes("Loading NABTA") && !t.includes("جارٍ تحميل NABTA")) return; await b.frame(); await wait(250); } };
const go = async (url) => { await b.go(url, 1500); await ready(); await wait(300); };

const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);
const leftovers = {};

const SCREENS = [
  [null, "landing", "/"],
  [null, "login", "/login"],
  [null, "register", "/register"],
  [null, "pricing", "/pricing"],
  [null, "help", "/help"],
  [null, "student-data", "/student-data"],
  ["student", "student-home", "/student"],
  ["student", "student-plan", "/student/plan"],
  ["student", "student-chapters", "/student/chapters"],
  ["student", "student-profile", "/student/profile"],
  ["student", "student-shop", "/student/shop"],
  ["student", "student-ranks", "/student/leaderboards"],
  ["student", "student-buddy", "/student/buddy"],
  ["teacher", "teacher-home", "/teacher"],
  ["teacher", "teacher-classroom", `/teacher/classrooms/${CLASS}`],
  ["teacher", "teacher-mastery", `/teacher/classrooms/${CLASS}/mastery`],
  ["teacher", "teacher-plans", `/teacher/classrooms/${CLASS}/plans`],
  ["teacher", "teacher-analytics", "/teacher/analytics"],
  ["teacher", "teacher-agent", "/teacher/agent"],
  ["teacher", "teacher-chapters", "/teacher/chapters"],
  ["owner", "school-overview", `/school?school=${SCHOOL}`],
  ["owner", "school-teachers", `/school/teachers?school=${SCHOOL}`],
  ["owner", "school-classes", `/school/classes?school=${SCHOOL}`],
  ["owner", "school-students", `/school/students?school=${SCHOOL}`],
  ["owner", "school-analytics", `/school/analytics?school=${SCHOOL}`],
  ["owner", "school-axis", `/school/axis?school=${SCHOOL}`],
  ["owner", "school-reports", `/school/reports?school=${SCHOOL}`],
  ["owner", "school-subscription", `/school/subscription?school=${SCHOOL}`],
  ["owner", "school-settings", `/school/settings?school=${SCHOOL}`],
].filter(([, name]) => !only || only.includes(name));

// Latin words that may stay in Arabic screens: brands, units, people and demo data.
const ALLOWED = /^(NABTA|Axis|XP|AI|CSV|PDF|LTI|Paddle|Google|OK|USD|ID|URL|PNG|Core|Growth|Scale|Starter|Free)$/;
const latinRuns = (body) => {
  const runs = body.match(/[A-Za-z][A-Za-z'’-]+(?:[ ,.:;!?]+[A-Za-z][A-Za-z'’-]+)+/g) ?? [];
  return [...new Set(runs.filter((r) => !/@|\.test|\.com/.test(r) && r.split(/[ ,.:;!?]+/).some((w) => w.length > 2 && !ALLOWED.test(w))))];
};

const layout = () => b.eval(`(() => {
  const h = document.documentElement;
  return { lang: h.lang, dir: h.dir, overflow: h.scrollWidth - h.clientWidth };
})()`);

for (const [w, h, scale, tag] of [[1440, 1000, 1, "desktop"], [390, 844, 2, "phone"]].filter(([, , , t]) => !sizeFilter || t === sizeFilter)) {
  await b.size(w, h, scale);
  for (const locale of ["en", "ar"].filter((l) => !localeFilter || l === localeFilter)) {
    for (const [user, name, url] of SCREENS) {
      await b.login(user, { locale });
      await go(url);
      const captured = await shot(`${OUT}${locale}/${name}-${tag}.png`);
      const l = await layout();
      check(`${name} ${locale} ${tag}: <html lang dir>`, l.lang === locale && l.dir === (locale === "ar" ? "rtl" : "ltr"), `${l.lang}/${l.dir}`);
      check(`${name} ${locale} ${tag}: no horizontal overflow`, l.overflow <= 1, `${l.overflow}px`);
      if (locale === "ar" && tag === "desktop") {
        const body = await text();
        const arabic = (body.match(/[؀-ۿ]/g) ?? []).length, latin = (body.match(/[A-Za-z]/g) ?? []).length;
        const runs = latinRuns(body);
        leftovers[name] = runs;
        check(`${name} ar: mostly Arabic text`, arabic > latin * 3, `arabic ${arabic} / latin ${latin}, ${runs.length} English phrases`);
      }
      console.log("shot", locale, name, tag + captured);
    }
  }
}

// The default-language and switcher checks run once: in a whole run, or in the desktop English part.
if (!only && (!sizeFilter || sizeFilter === "desktop") && (!localeFilter || localeFilter === "en")) {
  await b.size(1440, 1000, 1);
  // First visit: Accept-Language decides when there is no cookie; the cookie wins after that.
  await b.login(null);
  await b.acceptLanguage("ar-SA,ar;q=0.9,en;q=0.8");
  await go("/");
  let l = await layout();
  check("default: Accept-Language ar gives Arabic", l.lang === "ar" && l.dir === "rtl", `${l.lang}/${l.dir}`);
  await b.acceptLanguage("en-US,en;q=0.9");
  await go("/");
  l = await layout();
  check("default: Accept-Language en gives English", l.lang === "en" && l.dir === "ltr", `${l.lang}/${l.dir}`);
  await b.acceptLanguage("fr-FR,fr;q=0.9");
  await go("/");
  l = await layout();
  check("default: unsupported language falls back to English", l.lang === "en", l.lang);
  await b.acceptLanguage("ar");
  await b.locale("en");
  await go("/");
  l = await layout();
  check("cookie wins over Accept-Language", l.lang === "en", l.lang);

  // Switching in place, then persistence across navigation and on a signed-in page.
  await b.acceptLanguage("en-US");
  await b.login("teacher", { locale: "en" });
  await go("/teacher");
  await b.eval(`window.__marker = 1; [...document.querySelectorAll("button")].find((x) => x.querySelector("span[lang]") && x.offsetParent !== null).click()`);
  for (let i = 0; i < 40; i++) { await wait(250); await b.frame(); if ((await layout()).dir === "rtl" && /[؀-ۿ]{3}/.test(await text())) break; }
  l = await layout();
  check("switcher: page turns Arabic and RTL", l.lang === "ar" && l.dir === "rtl", `${l.lang}/${l.dir}`);
  check("switcher: no full reload", (await b.eval("window.__marker === 1")) === true);
  const cookie = await b.eval("document.cookie");
  check("switcher: cookie set", /nabta_locale=ar/.test(cookie), cookie.match(/nabta_locale=\w+/)?.[0] ?? "none");
  await go(`/teacher/classrooms/${CLASS}`);
  l = await layout();
  check("persistence: next page stays Arabic", l.lang === "ar", l.lang);
  await b.shot(`${OUT}switch-after-desktop.png`);
  await b.eval(`[...document.querySelectorAll("button")].find((x) => x.querySelector("span[lang]") && x.offsetParent !== null).click()`);
  for (let i = 0; i < 40; i++) { await wait(250); await b.frame(); if ((await layout()).dir === "ltr") break; }
  l = await layout();
  check("switcher: back to English", l.lang === "en" && l.dir === "ltr", `${l.lang}/${l.dir}`);
}

console.log("errors:", b.errors.length ? b.errors.join(" / ").slice(0, 600) : "none");
check("no uncaught page errors", b.errors.length === 0, b.errors.slice(0, 3).join(" / ").slice(0, 300));
let failed = 0;
for (const [s, name, detail] of results) { if (s === "FAIL") failed++; if (s === "FAIL" || process.argv.includes("--all")) console.log(`${s}  ${name}${detail ? `  (${detail})` : ""}`); }
console.log("\nEnglish phrases left on Arabic screens:");
for (const [name, runs] of Object.entries(leftovers)) if (runs.length) console.log(`  ${name}: ${runs.slice(0, 12).join(" | ")}`);
console.log(`\n${results.length - failed} of ${results.length} passed`);
writeFileSync(`${OUT}results-${part}.txt`, results.map((r) => r.join("  ")).join("\n") + "\n\nLeftovers:\n" + JSON.stringify(leftovers, null, 1));
await b.close();
process.exit(failed ? 1 : 0);
