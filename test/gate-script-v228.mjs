// v228 A receptionist script on every call, and the ask matches the offer they were emailed.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const gs = src.match(/function outGateScript\([\s\S]*?\n}/)[0], m = src.match(/async function outCallPoints\([\s\S]*?\n}/)[0];
let P = [];
const F = new Function("select", "secGet", src.match(/var DM_NOT_NAME = [\s\S]*?\nfunction dmFirst\([\s\S]*?\n}/)[0] + "\n" + gs + "\n" + m + ";return { outGateScript, outCallPoints }")(async (env, t) => t === "agent_prospects" ? P : [], async () => null);
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
await t("Asks for help, not the owner, and names the owner when we know them", async () => { const g = F.outGateScript({ decision_maker: "Sarah Mitchell", business_name: "Harbour Physio" }, "", false); assert.ok(/Maybe you can help me/.test(g[0]) && /Is Sarah around/.test(g[0])); assert.ok(g.some((x) => /best email/.test(x))); assert.ok(g.some((x) => /good time/.test(x) && /name/.test(x))); });
await t("Uses the after-hours test as the reason when that's the gap", async () => { const g = F.outGateScript({}, "We rang at 6:10pm and it went to voicemail.", true); assert.ok(g.some((x) => /rang after hours as a test/.test(x))); assert.ok(/where enquiries might be slipping/.test(g[1])); });
await t("Lost-leads prospects get the lost revenue check as the ask, and every call carries the script", async () => {
  P = [{ business_name: "Harbour Physio", decision_maker: "Sarah Mitchell", status: "sent", email: "a@b.au", leak_report: { pitch: "revenue_recovery" } }];
  const r = (await F.outCallPoints({}, ["Harbour Physio"]))["Harbour Physio"];
  assert.ok(r.points.some((x) => /lost revenue check/.test(x))); assert.ok(r.gate.length >= 4);
  P = [{ business_name: "Other", leak_report: { pitch: "growth_pack" } }];
  assert.ok((await F.outCallPoints({}, ["Other"]))["Other"].points.some((x) => /15-minute call/.test(x)));
});
await t("Shows on the Outreach screen and on the Telegram call sheet", async () => { assert.ok(src.includes("If the receptionist answers</b>") && src.includes("If the receptionist answers: ") && src.includes("gate: (pts[c.name] || {}).gate || []")); });
console.log(n + " passed, 0 failed");
