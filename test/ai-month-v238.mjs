// v238 (backlog 46): the AI allowance month rolls over at midnight Brisbane time on the 1st, like billing.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const M = new Function(src.match(/function aiMonth\([^\n]*/)[0] + "\n" + src.match(/function aiMonthStart\([^\n]*/)[0] + ";return { aiMonth, aiMonthStart };")();
let n = 0; const t = (name, f) => { f(); n++; console.log("  ✓ " + name); };
t("Just before midnight on 31 Dec in Brisbane it's still December; just after, it's January", () => {
  assert.equal(M.aiMonth(new Date("2026-12-31T13:59:00Z")), "2026-12"); assert.equal(M.aiMonth(new Date("2026-12-31T14:01:00Z")), "2027-01");
  assert.equal(M.aiMonth(new Date("2027-01-01T00:30:00Z")), "2027-01", "10:30am on the 1st is January (was December under UTC before 11am)");
});
t("The spend window starts at midnight Brisbane on the 1st", () => {
  assert.equal(M.aiMonthStart(new Date("2027-01-15T05:00:00Z")).toISOString(), "2026-12-31T14:00:00.000Z");
  assert.equal(M.aiMonthStart(new Date("2026-12-31T14:30:00Z")).toISOString(), "2026-12-31T14:00:00.000Z");
  assert.equal(M.aiMonthStart(new Date("2026-12-31T13:30:00Z")).toISOString(), "2026-11-30T14:00:00.000Z");
});
t("The limit, the meter's hard stop, top-ups and Studio's client view all use the same month", () => {
  assert.ok(src.includes("const month = aiMonth(), start = aiMonthStart();") && src.includes("const m = aiMonth();") && src.includes("function topupMonth() { return aiMonth(); }") && src.includes("const month = aiMonthStart();"));
});
console.log(n + " passed, 0 failed");
