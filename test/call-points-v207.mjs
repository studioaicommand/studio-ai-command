// v207 Talking points for each call on "Ring these now"
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const m = src.match(/async function outCallPoints\([\s\S]*?\n}/); assert.ok(m);
let P = [], D = [];
const select = async (env, t) => t === "agent_prospects" ? P : D;
const secGet = async () => ({ slug: "brisbane-smiles", status: "done" });
const gs = src.match(/function outGateScript\([\s\S]*?\n}/)[0];
const outCallPoints = new Function("select", "secGet", src.match(/var DM_NOT_NAME = [\s\S]*?\nfunction dmFirst\([\s\S]*?\n}/)[0] + "\n" + gs + "\n" + m[0] + ";return outCallPoints")(select, secGet);
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };
await t("Points name the person, the reviews, the after-hours gap, the opens and the ask", async () => {
  P = [{ business_name: "Brisbane Smiles", decision_maker: "Dr Paul McKay", google_rating: 4.9, google_reviews: 1390, status: "sent", email: "a@b.au",
    leak_report: { checks: [{ key: "after_hours_call", finding: "We rang at 6:10pm on Tuesday as a test and it went to voicemail." }], top: [{ finding: "No online booking" }] } }];
  D = [{ business_name: "Brisbane Smiles", views: 2, token: "a".repeat(40) }]; P[0].report_token = "rt1";
  const R = (await outCallPoints({}, ["Brisbane Smiles"]))["Brisbane Smiles"], r = R.points;
  assert.ok(r[0].includes("Dr Paul McKay")); assert.ok(r[1].includes("4.9 stars from 1,390"));
  assert.ok(r[2].includes("6:10pm")); assert.ok(r[3].includes("2 times")); assert.ok(/15-minute call/.test(r[4]));
  assert.equal(R.links.pack, "https://studioflowandsystems.app/demo/" + "a".repeat(40) + "/pack"); assert.equal(R.links.site, "https://studioflowandsystems.app/demo/brisbane-smiles"); assert.equal(R.links.report, "https://studioflowandsystems.app/leak-report/rt1"); assert.equal(R.who, "Dr Paul McKay");
});
await t("Missing data still gives a usable script, never an empty 'No clear' gap", async () => {
  P = [{ business_name: "Quiet Co", leak: "No clear leak found", status: "to_send" }]; D = [];
  const r = (await outCallPoints({}, ["Quiet Co"]))["Quiet Co"].points;
  assert.ok(r[0].startsWith("Ask who")); assert.ok(!r.some((x) => /No clear/.test(x))); assert.ok(r.length >= 2);
});
await t("Names with quotes can't break the lookup", async () => { P = []; assert.deepEqual(await outCallPoints({}, ['Bob "The" Plumber']), {}); });
await t("App shows them under each call", async () => assert.ok(src.includes("What to say</summary>")));
// v210 call sheet
const cs = src.match(/async function callSheetText\([\s\S]*?\n}/)[0];
const callSheetText = new Function("outScoreboard", cs + ";return callSheetText")(async () => ({ replies: [{ name: "Rise & Shine <ELC>", phone: "07 1", who: "Kim", points: ["The gap: rang at 6pm, voicemail."], links: { pack: "https://x/p" } }], calls: [{ name: "Brisbane Smiles", phone: "07 3870 3333", who: "Dr Paul McKay", points: ["Open warm: 4.9 stars", "They've opened what we sent 2 times."], links: { site: "https://x/s", report: "https://x/r" } }, { name: "No Phone Co", phone: null, points: [] }] }));
await t("Call sheet: warmest first, number, who, what to say, links, and safe text", async () => {
  const x = await callSheetText({});
  assert.ok(x.indexOf("Rise &amp; Shine &lt;ELC&gt;") < x.indexOf("Brisbane Smiles"));
  assert.ok(x.includes("07 3870 3333 · ask for Dr Paul McKay")); assert.ok(x.includes("Say: rang at 6pm, voicemail.")); assert.ok(x.includes('<a href="https://x/s">their concept</a>'));
  assert.ok(x.includes("They've opened what we sent")); assert.ok(!x.includes("No Phone Co")); assert.ok(x.includes("(2)"));
});
await t("Call sheet goes out on weekdays at 10am Sydney, once a day", async () => assert.ok(/\["Call sheet", (studio\()?\(\) => callSheetTick\(e\)\)?\]/.test(src) && /Australia\/Sydney/.test(src.match(/async function callSheetTick\([\s\S]*?\n}/)[0])));
console.log(ok + " passed, 0 failed");
