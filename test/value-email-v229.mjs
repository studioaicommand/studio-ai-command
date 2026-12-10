// v229 The monthly "what Command did for you" report is also emailed to a client's owner, in their brand.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const f = src.match(/async function valueMonthlyEmail\([\s\S]*?\n}/)[0];
const plain = src.match(/function alertPlain\([^\n]*/)[0], to = src.match(/function alertEmailTo\([^\n]*/)[0];
let inst = {}, sent = [], contacts = [];
const F = new Function("instGet", "upsertContact", "sendEmail", "brandedEmail", plain + "\n" + to + "\n" + f + ";return valueMonthlyEmail;")(
  async () => inst, async (env, c) => { contacts.push(c); return "c1"; }, async (env, id, subj, html) => sent.push({ subj, html }), (o) => "<branded>" + o.body + "</branded>");
const env = { ALERT_EMAIL: "tom@zen.example", GHL_TOKEN: "x", GHL_LOCATION_ID: "y" };
const L = { period: { label: "November 2026" } };
const text = "<b>What Command did for you in November 2026</b>\n\n💰 Worth about <b>$4,200</b>\n📅 12 bookings";
let n = 0; const t = async (name, f2) => { await f2(); n++; console.log("  ✓ " + name); };
await t("Studio's own Command doesn't email itself", async () => { inst = {}; assert.equal((await F(env, L, text)).sent, false); assert.equal(sent.length, 0); });
await t("A client owner gets it by email, in their brand, with their name and business", async () => {
  inst = { custom: true, business_name: "The Zen Academy", owner_first: "Tom" };
  assert.equal((await F(env, L, text)).sent, true);
  assert.equal(sent[0].subj, "What Command did for The Zen Academy in November 2026");
  assert.ok(sent[0].html.startsWith("<branded>Hi Tom,") && sent[0].html.includes("Worth about $4,200") && sent[0].html.includes("12 bookings") && !/<b>/.test(sent[0].html));
});
await t("No owner email or no GoHighLevel: it says why and sends nothing", async () => { sent = []; assert.equal((await F({}, L, text)).sent, false); assert.equal((await F({ ALERT_EMAIL: "a@b.co" }, L, text)).sent, false); assert.equal(sent.length, 0); });
await t("The monthly job sends it after the Telegram report and records it", async () => { assert.ok(src.includes("await valueMonthlyEmail(env, L, text)") && src.includes("emailed: !!(emailed && emailed.sent)")); });
console.log(n + " passed, 0 failed");
