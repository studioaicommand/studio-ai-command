// v238 (backlog 45): the hard monthly AI limit counts every usage row and never fails open on a database blip.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const fu = src.match(/async function fairUseCheck\([\s\S]*?\n}/)[0], sp = src.match(/var FAIR_USE_PAGE[\s\S]*?\nasync function fairUseSpend\([\s\S]*?\n}/)[0];
let usage = [], fail = false, saved = null, status = null, notes = [];
const select = async (env, t, q) => {
  if (t === "team_usage") { if (fail) throw new Error("timeout"); const lim = +q.match(/limit=(\d+)/)[1], off = +q.match(/offset=(\d+)/)[1]; return usage.slice(off, off + lim); }
  if (t === "team_settings") return status ? [{ value: status }] : [];
  return [];
};
const F = new Function("instGet", "secGet", "select", "aiMonth", "getSettings", "topupThisMonth", "saveSetting", "notify", "FAIR_USE_HARD_USD", "aiMonthStart", sp + "\n" + fu + ";return { fairUseCheck, fairUseSpend };")(
  async () => ({ custom: true }), async () => ({ monthly_aud: 100 }), select, () => "2026-12", async () => ({ pricing: { usd_aud: 1.5 } }), async () => 0, async (e, k, v) => { saved = v; status = v; }, async (e, t) => notes.push(t), 100, () => new Date("2026-12-01T00:00:00Z"));
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
await t("Counts all 6,500 calls of a busy client (not just the first 1,000 or 5,000)", async () => {
  usage = Array.from({ length: 6500 }, () => ({ cost_aud: 0.02 }));
  assert.equal(await F.fairUseSpend({}, new Date()), 130);
  const st = await F.fairUseCheck({}); assert.equal(st.spend_aud, 130); assert.equal(st.hard, true, "125 cap → hard stop at A$125"); assert.ok(globalThis.__sfHardStop.v);
});
await t("A failed read keeps the last status (still stopped), instead of counting A$0 and letting AI run", async () => {
  fail = true; saved = null;
  const st = await F.fairUseCheck({}); assert.ok(st.stale && st.hard); assert.equal(saved, null, "nothing overwritten"); assert.equal(globalThis.__sfHardStop.v, true);
});
await t("With no earlier status this month, a failed read changes nothing", async () => { status = null; assert.equal(await F.fairUseCheck({}), null); fail = false; });
await t("A small month still works in one read", async () => { usage = [{ cost_aud: 3.2 }, { cost_aud: 1.1 }]; assert.equal((await F.fairUseCheck({})).spend_aud, 4.3); });
console.log(n + " passed, 0 failed");
