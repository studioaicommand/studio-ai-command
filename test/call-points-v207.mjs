// v207 Talking points for each call on "Ring these now"
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const m = src.match(/async function outCallPoints\([\s\S]*?\n}/); assert.ok(m);
let P = [], D = [];
const select = async (env, t) => t === "agent_prospects" ? P : D;
const outCallPoints = new Function("select", m[0] + ";return outCallPoints")(select);
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };
await t("Points name the person, the reviews, the after-hours gap, the opens and the ask", async () => {
  P = [{ business_name: "Brisbane Smiles", decision_maker: "Dr Paul McKay", google_rating: 4.9, google_reviews: 1390, status: "sent", email: "a@b.au",
    leak_report: { checks: [{ key: "after_hours_call", finding: "We rang at 6:10pm on Tuesday as a test and it went to voicemail." }], top: [{ finding: "No online booking" }] } }];
  D = [{ business_name: "Brisbane Smiles", views: 2 }];
  const r = (await outCallPoints({}, ["Brisbane Smiles"]))["Brisbane Smiles"];
  assert.ok(r[0].includes("Dr Paul McKay")); assert.ok(r[1].includes("4.9 stars from 1,390"));
  assert.ok(r[2].includes("6:10pm")); assert.ok(r[3].includes("2 times")); assert.ok(/15-minute call/.test(r[4]));
});
await t("Missing data still gives a usable script, never an empty 'No clear' gap", async () => {
  P = [{ business_name: "Quiet Co", leak: "No clear leak found", status: "to_send" }]; D = [];
  const r = (await outCallPoints({}, ["Quiet Co"]))["Quiet Co"];
  assert.ok(r[0].startsWith("Ask who")); assert.ok(!r.some((x) => /No clear/.test(x))); assert.ok(r.length >= 2);
});
await t("Names with quotes can't break the lookup", async () => { P = []; assert.deepEqual(await outCallPoints({}, ['Bob "The" Plumber']), {}); });
await t("App shows them under each call", async () => assert.ok(src.includes("Talking points</summary>")));
console.log(ok + " passed, 0 failed");
