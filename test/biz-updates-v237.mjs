// v237 Changes by text: the owner says what changed, approves it, and every customer-facing AI uses it until it expires.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const blk = src.match(/var BIZ_UPD_MAX[\s\S]*?\nasync function bizRoute\([\s\S]*?\n}/)[0];
let store = {};
const B = new Function("secGet", "secPut", blk + ";return { bizUpdateApply, bizUpdateRemove, bizUpdates, bizActive, bizBriefBlock, bizRoute };")(async (e, k) => store[k] || null, async (e, k, v) => { store[k] = v; });
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
await t("Approving an update saves it and the brief tells customers first, with its end date", async () => {
  const r = await B.bizUpdateApply({}, { fact: "Closed from 24 December to 2 January. Back on 3 January at 9am.", kind: "closure", ends: "2027-01-02" });
  assert.ok(r.ok && /until 2027-01-02/.test(r.note));
  const b = B.bizBriefBlock(await B.bizUpdates({}), new Date("2026-12-11T00:00:00Z"));
  assert.ok(/LATEST UPDATES FROM THE OWNER/.test(b) && /win over anything else/.test(b) && b.includes("Closed from 24 December") && b.includes("(until 2027-01-02)"));
});
await t("A temporary update stops applying after its end date", async () => { assert.equal(B.bizBriefBlock(await B.bizUpdates({}), new Date("2027-01-03T02:00:00Z")), ""); });
await t("A future update is told as 'applies from'", async () => { await B.bizUpdateApply({}, { fact: "Pilates on Saturdays from January.", kind: "service", starts: "2027-01-10" }); assert.ok(B.bizBriefBlock(await B.bizUpdates({}), new Date("2026-12-11T00:00:00Z")).includes("(applies from 2027-01-10)")); });
await t("The same update isn't saved twice, and it can be removed", async () => {
  await B.bizUpdateApply({}, { fact: "pilates on saturdays from january.", kind: "service" });
  const items = await B.bizUpdates({}); assert.equal(items.filter((u) => /pilates/i.test(u.fact)).length, 1);
  await B.bizUpdateRemove({}, items.find((u) => /pilates/i.test(u.fact)).id); assert.ok(!(await B.bizUpdates({})).some((u) => /pilates/i.test(u.fact)));
});
await t("Empty updates are refused; bad dates are ignored", async () => { await assert.rejects(() => B.bizUpdateApply({}, { fact: "  " })); const r = await B.bizRoute("/biz-updates", "POST", { fact: "" }, {}); assert.ok(r.error); await B.bizUpdateApply({}, { fact: "New price: consults $95", kind: "price", ends: "soon" }); assert.equal((await B.bizUpdates({})).find((u) => /consults/.test(u.fact)).ends, null); });
await t("Wired in: the AI tool goes to approval, the brief reads it, owner-only route, Settings panel", async () => {
  assert.ok(src.includes('propose_business_update: "business_update"') && /case "business_update":\n(?:      if \(!\(await planHas\(env, "biz_updates"\)\)\) throw new Error\(planNeedMsg\("biz_updates"\)\);\n)?      return bizUpdateApply\(env, p\);/.test(src));
  assert.ok(src.includes('"propose_owner_task",\n  "propose_business_update"') && src.includes('"propose_owner_task", "propose_business_update", '));
  assert.ok(src.includes("bizBriefBlock(await bizUpdates(env)") && /client-offers\|biz-updates\|(locations\|)?sources/.test(src) && src.includes('id="ib-upd"') && src.includes('if (seg[0] === "biz-updates")'));
});
console.log(n + " passed, 0 failed");
