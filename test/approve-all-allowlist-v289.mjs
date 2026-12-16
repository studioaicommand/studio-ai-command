// v289 (red team R5) On a client copy, "Approve all" on a decision list is an allow-list: only internal cards
// (note, task, tags, owner to-do) are approved in one tap. Booking cancels/moves/books, contact deletes, finder and
// outreach emails, campaign enrolments, invoices and unknown types are held for one-at-a-time. Studio's own Command
// keeps approving the whole list. Runs the shipped autopilot code like test/approve-all-failsafe-v268.mjs.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker-client.mjs", import.meta.url), "utf8");
const from = src.indexOf('var AP_KEY = "autopilot";'), to = src.indexOf("function apSummaryText(");
assert.ok(from > 0 && to > from, "autopilot code found in worker-client.mjs");
let client = true, S = {}, approved = [], sent = [];
const ROWS = [
  { id: "c1", type: "ghl_reply", title: "Reply to Jo" },
  { id: "f1", type: "finder_email", title: "Email a new lead" },
  { id: "d1", type: "ghl_contact_delete", title: "Delete contact" },
  { id: "a1", type: "ghl_appointment_cancel", title: "Cancel tomorrow's bookings" },
  { id: "a2", type: "ghl_appointment_move", title: "Move booking" },
  { id: "a3", type: "ghl_appointment_book", title: "Book a class" },
  { id: "e1", type: "campaign_enrol", title: "Enrol in nurture" },
  { id: "o1", type: "outreach_email", title: "Cold email" },
  { id: "s1", type: "stripe_draft_invoice", title: "Draft invoice" },
  { id: "n1", type: "ghl_note", title: "Add a note" }
];
const deps = {
  instStudioMain: () => !client, instGet: async () => ({ custom: client }), secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = v; },
  select: async (e, t, q) => { const m = /id=in\.\(([^)]*)\)/.exec(q); if (m) { const ids = decodeURIComponent(m[1]).split(","); return ROWS.filter((x) => ids.includes(x.id)); } return ROWS.map((r) => ({ ...r, params: {}, result: {} })); },
  update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async (e, text, o) => { sent.push({ text, o }); },
  esc: (s) => String(s), brisbaneNow: () => ({ hour: 9, date: "2026-12-16" }), zoneNow: () => ({ hour: 9, date: "2026-12-16" }), tzValid: () => true, CLIENT_TZ_DEFAULT: "Australia/Sydney", CRON_NOT_DUE: "nd"
};
const F = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apApproveList, apDecisionList };")(...Object.values(deps));
let ok = 0; const t = async (n, f) => { approved = []; sent = []; await f(); ok++; console.log("  ✓ " + n); };
S.autopilot = { client_batch_opt_in: true, batch: true, client_opt_in: true };
const list = () => { S.ap_list = { ids: ROWS.map((r) => r.id) }; };
await t("Client: the 10 red-team cards -> only the note is approved in one tap", async () => {
  list(); const msg = await F.apApproveList({});
  assert.deepEqual(approved, ["n1"], "approved: " + approved.join(","));
  assert.ok(/Approved 1 /.test(msg) && /9 already done or held back/.test(msg), msg);
});
await t("Client: a card type nobody has heard of is held too (allow-list, not deny-list)", async () => {
  ROWS.push({ id: "x1", type: "some_future_type" }, { id: "k1", type: "ghl_task" }, { id: "g1", type: "ghl_tags" });
  list(); await F.apApproveList({});
  assert.deepEqual(approved.sort(), ["g1", "k1", "n1"]);
  ROWS.splice(-3);
});
await t("Client decision list: the Approve all button counts only the safe card and says why the rest wait", async () => {
  ROWS.unshift({ id: "k1", type: "ghl_task", title: "Call back" }); ROWS.splice(5, 1);
  await F.apDecisionList({});
  const m = sent[0]; assert.ok(m, "decision list sent");
  const all = m.o.buttons.flat().find((b) => b.callback_data === "da:list");
  assert.ok(all && /Approve all 2 /.test(all.text), all && all.text);
  assert.ok(/bookings, deletions/.test(m.text) && /approved one at a time/.test(m.text), m.text);
  ROWS.shift(); ROWS.splice(4, 0, { id: "a2", type: "ghl_appointment_move", title: "Move booking" });
});
await t("Studio's own Command: Approve all still covers the whole list", async () => {
  client = false; list(); await F.apApproveList({});
  assert.equal(approved.length, ROWS.length);
  client = true;
});
console.log(ok + " passed, 0 failed");
