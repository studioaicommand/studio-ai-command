// v285 Replies tell the truth: bulk "we have received a number of enquiries" notices are automatic (even with a
// "book a tour?" link), someone who wrote back is never scripted as "haven't replied yet", and outreach_numbers
// shows the real daily send limits.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };

const a = src.indexOf("var AUTO_REPLY_RES"), b = src.indexOf("async function checkReplies");
const isAutoReply = new Function(src.slice(a, b) + "; return isAutoReply;")();
await t("A bulk acknowledgement with a tour link and a question is automatic", async () => {
  const txt = "Thank you for your enquiry. We have received a number of enquiries and will respond within 24 hours. Our core hours are Monday to Friday 9am to 5pm. Would you like to book a tour? Request one here: https://example.com/tour\nKind regards, The Rise & Shine Team";
  assert.equal(isAutoReply(txt, "Re: A quick idea"), true);
  assert.equal(isAutoReply("Hi, we're currently experiencing a high volume of emails. We'll get back to you soon.", ""), true);
});
await t("Real people mentioning enquiries are still real replies", async () => {
  for (const x of ["We get a lot of enquiries after hours, can you call me tomorrow?", "Yes we have received your report, sounds good, let's chat Thursday.", "We've had a number of enquiries go missing, interested."]) assert.equal(isAutoReply(x, ""), false, x);
});

const m = src.match(/async function outCallPoints\([\s\S]*?\n}/)[0];
const gs = src.match(/function outGateScript\([\s\S]*?\n}/)[0];
let P = [], D = [];
const select = async (env, tb) => tb === "agent_prospects" ? P : D;
const outCallPoints = new Function("select", "secGet", src.match(/var DM_NOT_NAME = [\s\S]*?\nfunction dmFirst\([\s\S]*?\n}/)[0] + "\n" + gs + "\n" + m + ";return outCallPoints")(select, async () => null);
await t("Someone who wrote back is never told 'haven't replied yet'", async () => {
  P = [{ business_name: "F & M Plumbers", decision_maker: "Jared", status: "replied", email: "a@b.au", leak: "No online booking" }]; D = [];
  const r = (await outCallPoints({}, ["F & M Plumbers"]))["F & M Plumbers"].points;
  assert.ok(!r.some((x) => /haven't replied/.test(x)), r.join(" | "));
  assert.ok(r.some((x) => /wrote back/.test(x)));
  D = [{ business_name: "F & M Plumbers", views: 3, token: "a".repeat(40) }];
  const r2 = (await outCallPoints({}, ["F & M Plumbers"]))["F & M Plumbers"].points;
  assert.ok(r2.some((x) => /wrote back/.test(x)) && !r2.some((x) => /haven't replied/.test(x)));
});
await t("Not-yet-replied prospects keep their old lines", async () => {
  P = [{ business_name: "Quiet Co", status: "sent", email: "q@c.au" }]; D = [];
  assert.ok((await outCallPoints({}, ["Quiet Co"]))["Quiet Co"].points.some((x) => /haven't replied yet/.test(x)));
});

const lm = src.match(/async function clOutLimits\([\s\S]*?\n}/);
assert.ok(lm, "clOutLimits exists");
const sp = src.match(/function sendingPlan\([\s\S]*?\n}/)[0];
const clOutLimits = new Function("getSettings", "enrolCap", "var SENDING_DOMAINS_DEFAULT = [\"outreach.studioflowandsystems.com\"];\n" + sp + "\n" + lm[0] + ";return clOutLimits")(async () => ({ campaign: { per_domain_cap: 40 } }), async () => 40);
await t("outreach_numbers shows each address and its daily limit (it used to be empty)", async () => {
  const L = await clOutLimits({});
  assert.deepEqual(L, { new_cold_emails_per_day: 40, per_address: [{ address: "outreach.studioflowandsystems.com", per_day: 40 }], total_per_day: 40 });
  assert.ok(/const lim = await clOutLimits\(env\)/.test(src) && !/outLimits179 === "function" \? await outLimits179/.test(src));
});
await t("Past replies are re-checked once more with the wider check", async () => assert.ok(src.includes('outRecheckReplies(env, { key: "reply_recheck_v285" })')));
console.log(ok + " passed, 0 failed");
