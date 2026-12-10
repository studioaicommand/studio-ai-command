// v213 Test Academy: on a client's copy, replies to customers are never held for a decision list and never go out
// in one "Approve all". Studio's own Command keeps both.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const from = src.indexOf('var AP_KEY = "autopilot";'), to = src.indexOf("function apSummaryText(");
assert.ok(from > 0 && to > from);
let client = true, S = {}, approved = [], sentTg = [];
const ROWS = [{ id: "r1", type: "ghl_reply", title: "Reply to Sam about the January course" }, { id: "r2", type: "ghl_sms", title: "Text Jo her booking link" }, { id: "t1", type: "ghl_tags", title: "Tag 3 enquiries" }, { id: "t2", type: "ghl_note", title: "Add a note" }];
const deps = {
  instStudioMain: () => !client, instGet: async () => ({ custom: client }), secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = v; },
  select: async (e, t, q) => { const m = /id=in\.\(([^)]*)\)/.exec(q); return m ? ROWS.filter((r) => decodeURIComponent(m[1]).split(",").includes(r.id)) : ROWS; },
  update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async (e, t, o) => { sentTg.push({ t, o }); },
  esc: (s) => String(s), brisbaneNow: () => ({ hour: 9, date: "2026-12-10" }), CRON_NOT_DUE: "nd"
};
const F = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apOnAsk, apDecisionList, apApproveList, apCfg };")(...Object.values(deps));
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };
await t("Client copy that switched the decision list on: a customer reply still goes out for approval straight away", async () => {
  S.autopilot = { client_batch_opt_in: true, batch: true, client_opt_in: true };
  assert.equal((await F.apCfg({})).batch, true);
  assert.equal(await F.apOnAsk({}, { id: "r1", type: "ghl_reply" }), false, "not held");
  assert.equal(await F.apOnAsk({}, { id: "t1", type: "ghl_tags" }), true, "a tag change can wait for the list");
});
await t("Client decision list: Approve all leaves customer messages out and says so", async () => {
  await F.apDecisionList({});
  const m = sentTg.at(-1); const all = m.o.buttons.flat().find((b) => b.callback_data === "da:list");
  assert.ok(all && /Approve all 2 \(not customer messages\)/.test(all.text)); assert.ok(/approved one at a time/.test(m.t));
  await F.apApproveList({});
  assert.deepEqual(approved.sort(), ["t1", "t2"], "only the non-customer items were approved");
});
await t("Studio's own Command: Approve all covers everything, as before", async () => {
  client = false; approved = []; S = { autopilot: { batch: true } };
  assert.equal(await F.apOnAsk({}, { id: "r1", type: "ghl_reply" }), true);
  await F.apDecisionList({});
  assert.ok(sentTg.at(-1).o.buttons.flat().some((b) => b.text === "✅ Approve all 4"));
  await F.apApproveList({}); assert.equal(approved.length, 4);
});
console.log(ok + " passed, 0 failed");
