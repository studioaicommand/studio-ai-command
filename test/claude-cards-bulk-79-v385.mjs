// v385 SHOULD 79 (found v316): a card the Claude link made (a drafted email or text, a call log, a "Run again") went through
// in a one-tap Telegram "Approve all" with the owner's own cards: on Studio's own Command every one of them, on a client
// copy the call log (a note). v321 kept Claude's suggestions (claude_decide) out; now anything that came from Claude
// (params.source "claude_link") is read and approved on its own, on every copy, and a list saved before the fix
// that still holds them gets them held back on the tap.
// The shipped decision-list code (worker.mjs and worker-client.mjs) is run with its database calls mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

for (const build of ["worker.mjs", "worker-client.mjs"]) {
  const src = fs.readFileSync(path.join(ROOT, build), "utf8");
  const from = src.indexOf('var AP_KEY = "autopilot";'), to = src.indexOf("function apSummaryText(");
  ok(from > 0 && to > from, build + ": autopilot code found");
  const isClient = build === "worker-client.mjs";
  const ROWS = [
    { id: "n1", type: "ghl_note", title: "Add a note", params: { contact_id: "C1", note: "Owner's own note" }, result: {} },
    { id: "k1", type: "ghl_task", title: "Call back", params: { contact_id: "C1" }, result: {} },
    { id: "e1", type: "ghl_email", title: "Drafted in Claude: Email Zoe", params: { contact_id: "C2", subject: "Hi", body: "Hello", source: "claude_link" }, result: {} },
    { id: "s1", type: "ghl_sms", title: "Drafted in Claude: SMS Zoe", params: { contact_id: "C2", message: "Hello", source: "claude_link" }, result: {} },
    { id: "c1", type: "ghl_note", title: "Call logged in Claude: Zoe", params: { contact_id: "C2", note: "Call, logged in Claude.", source: "claude_link", kind: "call_log" }, result: {} },
    { id: "r1", type: "rerun_job", title: "Run again (asked in Claude): rankings", params: { job: "rankings", source: "claude_link" }, result: {} }
  ];
  const CLAUDE = ["e1", "s1", "c1", "r1"];
  const St = { autopilot: { client_batch_opt_in: true, batch: true, client_opt_in: true } }; const sent = [], approved = [];
  let selectFails = false;
  const deps = {
    instStudioMain: () => !isClient, instGet: async () => ({ custom: isClient }), secGet: async (e, k) => St[k] || null, secPut: async (e, k, v) => { St[k] = v; },
    select: async (e, t, q) => {
      if (selectFails) throw new Error("503");
      const m = /id=in\.\(([^)]*)\)/.exec(q);
      const want = /select=([^&]*)/.exec(q)?.[1]?.split(",") || null;
      const pick = (r) => want ? Object.fromEntries(Object.entries(r).filter(([k]) => want.includes(k))) : r;
      if (m) { const ids = decodeURIComponent(m[1]).split(","); return ROWS.filter((x) => ids.includes(x.id)).map(pick); }
      return ROWS.map(pick);
    },
    update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async (e, text, o) => { sent.push({ text, o }); },
    esc: (s) => String(s), brisbaneNow: () => ({ hour: 9, date: "2026-12-19" }), zoneNow: () => ({ hour: 9, date: "2026-12-19" }), tzValid: () => true, CLIENT_TZ_DEFAULT: "Australia/Sydney", CRON_NOT_DUE: "nd"
  };
  const F = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apApproveList, apDecisionList };")(...Object.values(deps));

  // the decision list leaves Claude's cards out of the saved list and out of the Approve all count
  await F.apDecisionList({});
  const ids = St.ap_list?.ids || [];
  ok(CLAUDE.every((x) => !ids.includes(x)) && ids.includes("n1") && ids.includes("k1"), build + ": the saved list leaves every card from Claude out (" + ids.join(",") + ")");
  const btn = (sent[0]?.o?.buttons || []).flat().find((b) => b.callback_data === "da:list");
  ok(btn && /Approve all 2 /.test(btn.text), build + ": the Approve all button counts only the owner's note and task (" + (btn && btn.text) + ")");
  ok(/came from Claude are approved one at a time/.test(sent[0]?.text || ""), build + ": the list says anything from Claude is approved one at a time");
  ok((sent[0]?.o?.buttons || []).flat().some((b) => b.callback_data === "ap:e1"), build + ": Claude's draft still has its own Approve button");

  // the tap approves only the owner's own cards
  approved.length = 0;
  const m1 = await F.apApproveList({});
  ok(approved.join(",") === "n1,k1", build + ": one tap approves only the note and the task (" + approved.join(",") + "; " + m1 + ")");

  // a list saved before this fix, still holding Claude's cards: the tap holds them back
  St.ap_list = { ids: ["n1", "e1", "s1", "c1", "r1", "k1"] }; approved.length = 0;
  const m2 = await F.apApproveList({});
  ok(approved.join(",") === "n1,k1" && /4 already done or held back/.test(m2), build + ": an old list holding Claude's cards approves only the owner's two (" + approved.join(",") + "; " + m2 + ")");

  if (isClient) {
    // a client copy still approves nothing when it can't see the cards
    St.ap_list = { ids: ["n1", "k1"] }; approved.length = 0; selectFails = true;
    const m3 = await F.apApproveList({}); selectFails = false;
    ok(approved.length === 0 && /Nothing approved/.test(m3), "worker-client.mjs: a database blip on the check still approves nothing");
  } else {
    // Studio: a blip on the re-check still approves the list as it was posted (already without Claude's cards)
    await F.apDecisionList({}); approved.length = 0; selectFails = true;
    await F.apApproveList({}); selectFails = false;
    ok(approved.join(",") === "n1,k1", "worker.mjs: a database blip on the re-check approves the posted list, which never held Claude's cards (" + approved.join(",") + ")");
  }
}
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("SHOULD 79: all passed");
