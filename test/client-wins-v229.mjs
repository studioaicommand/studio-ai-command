// v229 After a client's great month, Studio gets a referral ask and a case study draft (nothing is sent automatically).
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const blk = src.match(/var WIN_MIN_AUD[\s\S]*?\nasync function fleetWinsWatch\([\s\S]*?\n}/)[0];
let store = {}, reports = [], notes = [];
const W = new Function("secGet", "secPut", "insert", "notify", blk + ";return { fleetWinDrafts, fleetWinsWatch };")(
  async (env, k) => store[k] || null, async (env, k, v) => { store[k] = v; }, async (env, t, rows) => { reports.push(...rows); return rows; }, async (env, t) => { notes.push(t); });
const st = (lm, extra = {}) => ({ ok: true, owner_first: "Tom", industry: "meditation school", value: { last_month: { label: "November 2026", ...lm } }, ...extra });
const it = { id: "c1", business: "The Zen Academy" };
const d3 = new Date("2026-12-03T02:00:00Z");
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
await t("A great month gives one referral ask and one case study draft, and tells Ty", async () => {
  await W.fleetWinsWatch({}, [it], [st({ total: 4200, cost: 997, roi: 4.2, bookings: 12, hours: 9 })], d3);
  assert.equal(reports.length, 1); assert.ok(/Client win: The Zen Academy · November 2026/.test(reports[0].title));
  assert.ok(reports[0].body.includes("Hi Tom,") && reports[0].body.includes("12 bookings and 9 hours of admin") && reports[0].body.includes("$4,200") && reports[0].body.includes("get their OK before publishing"));
  assert.ok(/great November 2026/.test(notes[0]));
});
await t("Only once per client per month", async () => { await W.fleetWinsWatch({}, [it], [st({ total: 4200, cost: 997, roi: 4.2 })], d3); assert.equal(reports.length, 1); });
await t("An ordinary month, a down client or the 1st of the month: nothing", async () => {
  store = {}; reports = [];
  await W.fleetWinsWatch({}, [it], [st({ total: 900, cost: 997, roi: 0.9 })], d3);
  await W.fleetWinsWatch({}, [it], [st({ total: 5000, cost: 2997, roi: 1.7 })], d3);
  await W.fleetWinsWatch({}, [it], [null], d3);
  await W.fleetWinsWatch({}, [it], [st({ total: 9000, cost: 997, roi: 9 })], new Date("2026-11-30T15:00:00Z"));
  assert.equal(reports.length, 0);
});
await t("Names can't inject markup into Ty's Telegram", async () => { const d = W.fleetWinDrafts({ business: "<b>X</b>" }, st({ total: 2000, roi: 5 })); assert.ok(!/<b>/.test(d.ask + d.cs)); });
await t("Wired into the hourly client check, and each client reports owner and last month's bookings", async () => { assert.ok(src.includes("await fleetWinsWatch(env, items, statuses)") && src.includes("bookings: l.bookings, hours: l.hours_saved") && src.includes("owner_first: inst229.owner_first")); });
console.log(n + " passed, 0 failed");
