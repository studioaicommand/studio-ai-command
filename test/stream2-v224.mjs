// v224 Second outreach stream: the lost-leads offer sends from ty@outreach.studioflowandsystems.com.au with its own warm-up.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const block = src.match(/var S2_DEFAULT[\s\S]*?\nasync function s2Set/)[0].replace(/\nasync function s2Set$/, "");
let rows = [], prospect = null, saved = null;
const select = async (env, table, q) => (/id=eq\./.test(q) ? (prospect ? [prospect] : []) : rows);
const enc = encodeURIComponent;
const S = new Function("select", "enc", block + ";return { S2_DEFAULT, S2_RAMP, s2Cfg, s2Cap, s2Today, s2Route };")(select, enc);
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
const day = 864e5, on = (d) => ({ campaign: { stream2: { on: true, start: new Date(Date.now() - d * day).toISOString() } } });
await t("Off by default: nothing changes until it's switched on", async () => { assert.equal(S.s2Cfg({}).on, false); assert.equal(await S.s2Route({}, {}, { pitch: "revenue_recovery" }), null); assert.equal(S.s2Cap(S.s2Cfg({})), 0); });
await t("Warms up 10, 20, 30, then 40 a day and never more", async () => { assert.equal(S.s2Cap(S.s2Cfg(on(0))), 10); assert.equal(S.s2Cap(S.s2Cfg(on(8))), 20); assert.equal(S.s2Cap(S.s2Cfg(on(15))), 30); assert.equal(S.s2Cap(S.s2Cfg(on(40))), 40); });
await t("Only the lost-leads offer goes to the second address", async () => { rows = [{ id: 1 }, { id: 2 }]; const r = await S.s2Route({}, on(0), { pitch: "revenue_recovery" }); assert.equal(r.tag, "sf-au-campaign03-2026"); assert.equal(r.today, 2); assert.equal(r.cap, 10); assert.equal(r.sender, "ty@outreach.studioflowandsystems.com.au"); assert.equal(await S.s2Route({}, on(0), { pitch: "growth_pack" }), null); });
await t("Reads the offer from the prospect when the action doesn't carry it", async () => { prospect = { pitch: "revenue_recovery" }; assert.ok(await S.s2Route({}, on(0), { prospect_id: "x" })); prospect = { pitch: "growth_pack" }; assert.equal(await S.s2Route({}, on(0), { prospect_id: "x" }), null); });
await t("Enrolment uses the stream's tag and limit, and one business is never in both", async () => {
  const f = src.match(/async function enrolInCampaign\([\s\S]*?\n}/)[0];
  assert.ok(/s2Route\(env, settings, p\)/.test(f) && /tags\.push\(entryTag\)/.test(f) && /campaign: entryTag/.test(f) && /today\.length - s2n >= cap/.test(f));
  const cc = src.match(/function campaignConfig\([\s\S]*?\n}/)[0]; assert.ok(/previous_campaign_tags = \[\.\.\.c\.previous_campaign_tags, s2tag\]/.test(cc));
});
await t("Outreach screen has the switch", async () => { assert.ok(src.includes('id="orS2"') && src.includes("stream2_on") && src.includes("await s2Set(env, body.stream2_on)")); });
await t("Fails closed: if today's count can't be read, nothing goes out from the second address", async () => {
  const bad = new Function("select", "enc", block + ";return { s2Route };")(async () => { throw new Error("db down"); }, enc);
  await assert.rejects(() => bad.s2Route({}, on(0), { pitch: "revenue_recovery" }), (e) => e.retryable === true && /second address/.test(e.message));
});
console.log(n + " passed, 0 failed");
