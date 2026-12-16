// v220 Where clients come from and a pipeline for each offer, from the business's own GoHighLevel (read only).
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const code = ["var SRC_CACHE_MS", "function srcChannel", "async function srcReport", "function srcWithSpend", "async function srcRoute"].map((h) => { const i = src.indexOf(h); return h.startsWith("var") ? src.slice(i, src.indexOf("\n", i)) : src.slice(i, src.indexOf("\n}\n", i) + 2); }).join("\n");
const now = Date.now(), d = (n) => new Date(now - n * 864e5).toISOString();
const OPS = { p1: [
  { id: "o1", pipelineStageId: "s1", status: "open", monetaryValue: 390, createdAt: d(2), contactId: "c1", source: "Chat Widget" },
  { id: "o2", pipelineStageId: "s2", status: "won", monetaryValue: 390, createdAt: d(5), contactId: "c2", attributions: [{ fbclid: "abc", utmSource: "facebook" }] },
  { id: "o3", pipelineStageId: "s2", status: "won", monetaryValue: 390, createdAt: d(6), contactId: "c3" },
  { id: "o4", pipelineStageId: "s1", status: "lost", monetaryValue: 0, createdAt: d(8), contactId: "c4", source: "form: free intro" },
  { id: "old", pipelineStageId: "s1", status: "won", monetaryValue: 999, createdAt: d(200), contactId: "c5", source: "referral" } ],
  p2: [{ id: "o5", pipelineStageId: "r1", status: "won", monetaryValue: 4900, createdAt: d(3), contactId: "c6", source: "Referral from Kate" }] };
const S = {}; let ghlCalls = 0;
const deps = { enabled: () => true, json: (o, s = 200) => ({ s, o }), secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = JSON.parse(JSON.stringify(v)); },
  listPipelines: async () => { ghlCalls++; return { pipelines: [{ id: "p1", name: "Beginners course", stages: [{ id: "s1", name: "Enquiry" }, { id: "s2", name: "Enrolled" }] }, { id: "p2", name: "Bali retreat", stages: [{ id: "r1", name: "Deposit paid" }] }] }; },
  searchOpportunities: async (e, { pipeline_id }) => ({ opportunities: OPS[pipeline_id] }),
  getContact: async (e, id) => ({ contact: id === "c3" ? { attributionSource: { gclid: "g1", utmSource: "google", utmMedium: "cpc" } } : {} }) };
const F = new Function(...Object.keys(deps), code + "\nreturn { srcRoute, srcChannel };")(...Object.values(deps));
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
let r;
await t("Each lead goes under the channel it came from", async () => {
  r = (await F.srcRoute("/sources", "GET", { days: "30" }, {})).o;
  const ch = Object.fromEntries(r.channels.map((c) => [c.channel, c]));
  assert.equal(ch["Website chat"].leads, 1); assert.equal(ch["Meta ads (Facebook, Instagram)"].won, 1); assert.equal(ch["Google Ads"].won, 1);
  assert.equal(ch["Website forms"].leads, 1); assert.equal(ch["Referrals"].won_value, 4900);
  assert.ok(!r.channels.some((c) => c.won_value === 999), "older than the window is left out");
  assert.deepEqual(r.totals, { leads: 5, won: 3, won_value: 5680 });
});
await t("A pipeline for each offer: stages, open value, won and lost", async () => {
  const p = r.pipelines.find((x) => x.name === "Beginners course");
  assert.equal(p.leads, 4); assert.equal(p.won, 2); assert.equal(p.lost, 1); assert.equal(p.open_value, 390); assert.equal(p.stages[0].n, 1);
});
await t("Spend gives cost per lead and per new client", async () => {
  await F.srcRoute("/sources/spend", "POST", { channel: "Google Ads", monthly_aud: 600 }, {});
  r = (await F.srcRoute("/sources", "GET", { days: "30" }, {})).o;
  const g = r.channels.find((c) => c.channel === "Google Ads"); assert.equal(g.cost_per_won, 600); assert.equal(g.spend, 600);
});
await t("Cached for 30 minutes so GoHighLevel isn't asked every view", async () => { const before = ghlCalls; await F.srcRoute("/sources", "GET", { days: "30" }, {}); assert.equal(ghlCalls, before); });
await t("Owner-only and wired in", async () => { assert.ok(/client-offers\|(biz-updates\|)?(locations\|)?sources(\|claude-link)?(\|gmail-watch)?\)/.test(src)); assert.ok(src.includes('seg[0] === "sources"')); assert.ok(src.includes("v220sources(el)")); });
console.log(n + " passed, 0 failed");
