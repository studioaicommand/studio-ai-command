// v268 (red team R3) On a client copy, "Approve all" on a decision list approves nothing when it can't check which
// cards are messages to customers (database down, or a card missing from the answer). Studio's own Command keeps
// its old behaviour. Uses the shipped autopilot code like test/academy-approvals-safe-v213.mjs.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const from = src.indexOf('var AP_KEY = "autopilot";'), to = src.indexOf("function apSummaryText(");
assert.ok(from > 0 && to > from);
let client = true, S = {}, approved = [], mode = "ok";
const ROWS = [{ id: "r1", type: "ghl_reply" }, { id: "w1", type: "winback_campaign" }, { id: "t1", type: "ghl_tags" }, { id: "t2", type: "ghl_note" }];
const deps = {
  instStudioMain: () => !client, instGet: async () => ({ custom: client }), secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = v; },
  select: async (e, t, q) => { if (mode === "down") throw new Error("Supabase GET 503"); const m = /id=in\.\(([^)]*)\)/.exec(q); const ids = m ? decodeURIComponent(m[1]).split(",") : []; const r = ROWS.filter((x) => ids.includes(x.id)); return mode === "partial" ? r.slice(1) : r; },
  update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async () => {},
  esc: (s) => String(s), brisbaneNow: () => ({ hour: 9, date: "2026-12-10" }), CRON_NOT_DUE: "nd"
};
const F = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apApproveList };")(...Object.values(deps));
let ok = 0; const t = async (n, f) => { approved = []; await f(); ok++; console.log("  ✓ " + n); };
S.autopilot = { client_batch_opt_in: true, batch: true, client_opt_in: true };
const list = () => { S.ap_list = { ids: ROWS.map((r) => r.id) }; };
await t("Database answers: only the two internal items are approved; the customer reply and the win-back card are not", async () => {
  list(); const msg = await F.apApproveList({});
  assert.deepEqual(approved.sort(), ["t1", "t2"]); assert.ok(/Approved 2/.test(msg));
});
await t("Database down: nothing is approved and the owner is told plainly", async () => {
  mode = "down"; list(); const msg = await F.apApproveList({});
  assert.deepEqual(approved, []); assert.ok(/Nothing approved/.test(msg), msg);
});
await t("A card missing from the answer: nothing is approved", async () => {
  mode = "partial"; list(); const msg = await F.apApproveList({});
  assert.deepEqual(approved, []); assert.ok(/Nothing approved/.test(msg));
});
await t("Studio's own Command: Approve all covers everything, as before (no lookup needed)", async () => {
  mode = "down"; client = false; list(); await F.apApproveList({});
  assert.deepEqual(approved.sort(), ["r1", "t1", "t2", "w1"]);
});
console.log(ok + " passed, 0 failed");
