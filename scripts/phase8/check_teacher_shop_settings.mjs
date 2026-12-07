/**
 * Teacher Classroom Shop Settings UI checks.
 *
 * Static/local only. No database, RPC execution or mutation.
 */
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../../src/app/teacher/classrooms/[classroomId]/page.tsx");
const action = read("../../src/app/actions/economy.ts");
const panel = read("../../src/features/economy/components/classroom-shop-settings-panel.tsx");
// The panel's words live in its bilingual catalogue; the panel must read them from there.
const panelCopy = read("../../src/i18n/messages/student-economy.ts");

let pass = 0;
let fail = 0;

function test(name, fn) {
  try {
    fn();
    pass += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    fail += 1;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function includes(source, needle, label) {
  assert(source.includes(needle), `${label} missing ${needle}`);
}

test("teacher page loads the owning classroom's shop setting", () => {
  includes(page, 'from("classroom_shop_settings")', "settings query");
  includes(page, '.eq("classroom_id", classroomId)', "classroom filter");
  // Colleagues can open a shared class, so the page finds the lead and shows the panel only to them.
  includes(page, 'const leads = classroom.teacher_id === user.id', "lead teacher check");
  assert(page.indexOf('{leads ? <>') > 0 && page.indexOf('{leads ? <>') < page.indexOf('<ClassroomShopSettingsPanel'), "the panel must sit inside the lead-only part");
  includes(page, "ClassroomShopSettingsPanel", "settings panel");
});

test("settings panel is default-off and explicit about scope", () => {
  includes(panel, "getI18n(studentEconomy)", "panel catalogue");
  includes(panel, "shopEnabled ? t.on : t.off", "on/off label wiring");
  includes(panel, "{t.body}", "scope copy wiring");
  includes(panelCopy, "Shop off", "off label");
  includes(panelCopy, "Shop on", "on label");
  includes(panelCopy, "off by default", "default-off copy");
  includes(panelCopy, "does not add items, prices, purchases or Wallet XP", "scope boundary");
});

test("settings change requires explicit confirmation", () => {
  includes(panel, 'name="confirm"', "confirmation field");
  includes(panel, "required", "required confirmation");
  includes(panel, "{t.confirm}", "confirmation copy wiring");
  includes(panelCopy, "I understand", "confirmation copy");
});

test("settings panel calls only the existing RPC through the server action", () => {
  includes(panel, "setClassroomShopEnabled", "server action import");
  includes(action, ".rpc(\"set_classroom_shop_enabled\"", "existing RPC call");
  assert(!panel.includes(".rpc("), "client panel must not call RPC directly");
  assert(!action.includes("purchase_shop_item"), "settings must not purchase");
  assert(!action.includes("fund_event"), "settings must not fund wallets");
});

test("server action rechecks teacher role and classroom ownership", () => {
  includes(action, 'requireActionRole("teacher")', "teacher action guard");
  includes(action, '.eq("teacher_id", user.id)', "server-side ownership filter");
  includes(action, 'z.literal("on")', "confirmation validation");
  includes(action, "p_classroom_id", "RPC classroom argument");
  includes(action, "p_enabled", "RPC boolean argument");
});

test("settings load failure has a retry action", () => {
  includes(panel, "retryHref", "retry prop");
  includes(panel, "aria-label={t.retryLabel}", "retry accessible name wiring");
  includes(panelCopy, "Try loading the classroom shop setting again", "retry accessible name");
  includes(page, "isRetryableLoadError", "retry classification");
});

test("settings UI has no catalogue, purchase or XP data", () => {
  for (const forbidden of ["shop_items", "shop_purchases", "wallet_transactions", "student_wallets", "xp_transactions"]) {
    assert(!panel.includes(forbidden), `panel unexpectedly reads ${forbidden}`);
    assert(!action.includes(forbidden), `action unexpectedly reads ${forbidden}`);
  }
});

console.log(`\nTEACHER SHOP SETTINGS CHECKS: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
