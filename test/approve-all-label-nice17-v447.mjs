// v447 (NICE 17) On Studio's own Command the decision list's Approve all button said "(not customer messages)", but
// Studio approves customer messages in bulk; what it holds back is outreach switches, daily cap changes and Claude's
// suggestions. The button now says "(the rest one at a time)" there. A client's copy still says "(not customer messages)".
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const from = src.indexOf('var AP_KEY = "autopilot";'), to = src.indexOf("function apSummaryText(");
assert.ok(from > 0 && to > from);
let client = false, S = {}, approved = [], sentTg = [], ROWS = [];
const deps = {
  instStudioMain: () => !client, instGet: async () => ({ custom: client }), secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = v; },
  select: async (e, t, q) => { const m = /id=in\.\(([^)]*)\)/.exec(q); return m ? ROWS.filter((r) => decodeURIComponent(m[1]).split(",").includes(r.id)) : ROWS; },
  update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async (e, t, o) => { sentTg.push({ t, o }); },
  esc: (s) => String(s), brisbaneNow: () => ({ hour: 9, date: "2026-12-23" }), CRON_NOT_DUE: "nd"
};
const F = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apDecisionList, apApproveList };")(...Object.values(deps));
const allBtn = () => sentTg.at(-1).o.buttons.flat().find((b) => b.callback_data === "da:list");
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };
await t("Studio's own Command: a Claude suggestion is held back and the button doesn't mention customer messages", async () => {
  client = false; S = { autopilot: { batch: true } }; approved = [];
  ROWS = [{ id: "r1", type: "ghl_reply", title: "Reply to Sam" }, { id: "s1", type: "ghl_sms", title: "Text Jo" }, { id: "c1", type: "claude_decide", title: "Claude suggests approving a card", params: {} }];
  await F.apDecisionList({});
  const b = allBtn();
  assert.ok(b, "Approve all is shown");
  assert.ok(!/customer messages/.test(b.text), "no 'customer messages' on Studio: " + b.text);
  assert.equal(b.text, "✅ Approve all 2 (the rest one at a time)");
  assert.ok(/anything that came from Claude are approved one at a time/.test(sentTg.at(-1).t));
  await F.apApproveList({});
  assert.deepEqual(approved.sort(), ["r1", "s1"], "Studio still approves customer messages in bulk, the suggestion is left");
});
await t("Studio's own Command: an outreach switch and a cap change held back, same wording", async () => {
  approved = [];
  ROWS = [{ id: "r1", type: "ghl_reply", title: "Reply to Sam" }, { id: "s1", type: "ghl_sms", title: "Text Jo" }, { id: "o1", type: "outreach_stream", title: "Pause email outreach", params: {} }, { id: "d1", type: "daily_cap", title: "Daily cap 40", params: {} }];
  await F.apDecisionList({});
  assert.equal(allBtn().text, "✅ Approve all 2 (the rest one at a time)");
});
await t("Studio's own Command with nothing held back: no note on the button, as before", async () => {
  ROWS = [{ id: "r1", type: "ghl_reply", title: "Reply to Sam" }, { id: "s1", type: "ghl_sms", title: "Text Jo" }];
  await F.apDecisionList({});
  assert.equal(allBtn().text, "✅ Approve all 2");
});
await t("Client copy: the button still says it leaves customer messages out", async () => {
  client = true; S = { autopilot: { client_batch_opt_in: true, batch: true, client_opt_in: true } };
  ROWS = [{ id: "r1", type: "ghl_reply", title: "Reply to Sam" }, { id: "t1", type: "ghl_tags", title: "Tag 3 enquiries" }, { id: "t2", type: "ghl_note", title: "Add a note" }];
  await F.apDecisionList({});
  assert.equal(allBtn().text, "✅ Approve all 2 (not customer messages)");
});
console.log(ok + " passed, 0 failed");
