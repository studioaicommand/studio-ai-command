// v321 Red team R29 (17 Dec): on Studio's own Command one Telegram "Approve all" tap changed a daily cap and turned
// daily cold emails back on, which v317/v318 promise never happens in a one-tap Approve all: Claude wrapped each card in
// a decide_card suggestion (claude_decide), the suggestions were in the list and approving one approves the card it
// points at. Now a Claude link suggestion is never in a one-tap Approve all on any copy (like a stream switch or a cap
// change), and on Studio's own Command the tap looks at each card's type again before approving.
// Part A: Studio build (worker.mjs) end to end through the Claude link and the real Telegram hook, everything mocked.
// Part B: the shipped decision-list code (worker.mjs and worker-client.mjs) with its database calls mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, headers = {}) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const owner = { authorization: "Bearer academy-key" };
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const tool = async (mp, name, args) => { const r = await rpc(mp, "tools/call", { name, arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return j; };
const all = () => S.DB.team_actions || (S.DB.team_actions = []);
let n = 0; const reId = (a) => { a.id = "a29" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; return a.id; };
const sec = async (k) => { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k + "|telegram")); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48); };
let upd = 900;
const tap = async () => raw("POST", "/api/v1/telegram/hook", { update_id: ++upd, callback_query: { id: "cb" + upd, data: "da:list", from: { username: "owner" }, message: { message_id: 55, chat: { id: 7 }, text: "📋 things need you" } } }, { "X-Telegram-Bot-Api-Secret-Token": await sec("academy-key") });
try {
  // Studio's own Command
  delete S.env.FLEET_TOKEN;
  put("instance", { is_studio: true, modules: (setting("instance") || {}).modules });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" }, owner);
  put("outreach_daily", { on: false, target: 40, start: "2026-11-01T00:00:00.000Z", cities: ["Brisbane"], verticals: [], hours: [6, 19], pitch: "mix" });
  put("ai_lean", { mode: "off", bg_cap_usd: 12, checked: "2026-12-16", note: "" });
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  ok((await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, owner)).s === 200, "Owner switches Claude drafting on");

  // Claude asks to raise the AI cap 12 -> 200 and to turn daily cold emails back on, then suggests approving both
  const c1 = await tool(mp, "daily_cap", { cap: "background_ai_usd", value: 200 });
  const c2 = await tool(mp, "outreach_stream", { stream: "cold_email", action: "resume" });
  ok(c1?.saved_for_approval && c2?.saved_for_approval, "Claude's cap change and stream switch are waiting cards");
  const capCard = all().find((a) => a.type === "daily_cap"), streamCard = all().find((a) => a.type === "outreach_stream");
  const CAP = reId(capCard), STREAM = reId(streamCard);
  const s1 = await tool(mp, "decide_card", { action_id: CAP, decision: "approve" });
  const s2 = await tool(mp, "decide_card", { action_id: STREAM, decision: "approve" });
  ok(s1?.saved_for_approval && s2?.saved_for_approval, "Claude's two suggestions to approve them are saved");
  const sugg = all().filter((a) => a.type === "claude_decide");
  ok(sugg.length === 2 && sugg.every((a) => a.status === "pending"), "Two waiting suggestions");
  const SUG = sugg.map((a) => a.id);

  // a decision list saved with the suggestions in it (as before this fix), then one tap of Approve all
  put("ap_list", { ids: SUG, at: new Date().toISOString() });
  const r = await tap();
  ok(r.s === 200, "The Telegram Approve all tap is accepted");
  ok(setting("ai_lean").bg_cap_usd === 12, "The background AI daily spend cap stays US$12 (is " + setting("ai_lean").bg_cap_usd + ")");
  ok(setting("outreach_daily").on === false, "Daily cold emails stay off");
  ok(sugg.every((a) => a.status === "pending"), "Both suggestions still wait to be read on their own");
  ok(capCard.status === "pending" && streamCard.status === "pending", "Both original cards still wait");

  // approving a suggestion on its own still works (the owner's explicit tap)
  const one = await raw("POST", "/api/v1/team/actions/" + SUG[0] + "/approve", {}, owner);
  ok(one.s === 200 && setting("ai_lean").bg_cap_usd === 200, "Approving the cap suggestion on its own still changes the cap");
} finally { await S.close(); }

// Part B: the decision list itself leaves suggestions out of ap_list and out of the Approve all count, on both copies
for (const build of ["worker.mjs", "worker-client.mjs"]) {
  const src = fs.readFileSync(path.join(ROOT, build), "utf8");
  const from = src.indexOf('var AP_KEY = "autopilot";'), to = src.indexOf("function apSummaryText(");
  ok(from > 0 && to > from, build + ": autopilot code found");
  const isClient = build === "worker-client.mjs";
  const ROWS = [
    { id: "n1", type: "ghl_note", title: "Add a note", params: {}, result: {} },
    { id: "k1", type: "ghl_task", title: "Call back", params: {}, result: {} },
    { id: "d1", type: "claude_decide", title: "Claude suggests approving: cap", params: { target_id: "x", decision: "approve" }, result: {} },
    { id: "d2", type: "claude_decide", title: "Claude suggests approving: stream", params: { target_id: "y", decision: "approve" }, result: {} }
  ];
  const St = { autopilot: { client_batch_opt_in: true, batch: true, client_opt_in: true } }; const sent = [], approved = [];
  const deps = {
    instStudioMain: () => !isClient, instGet: async () => ({ custom: isClient }), secGet: async (e, k) => St[k] || null, secPut: async (e, k, v) => { St[k] = v; },
    select: async (e, t, q) => { const m = /id=in\.\(([^)]*)\)/.exec(q); if (m) { const ids = decodeURIComponent(m[1]).split(","); return ROWS.filter((x) => ids.includes(x.id)); } return ROWS; },
    update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async (e, text, o) => { sent.push({ text, o }); },
    esc: (s) => String(s), brisbaneNow: () => ({ hour: 9, date: "2026-12-16" }), zoneNow: () => ({ hour: 9, date: "2026-12-16" }), tzValid: () => true, CLIENT_TZ_DEFAULT: "Australia/Sydney", CRON_NOT_DUE: "nd"
  };
  const F = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apApproveList, apDecisionList };")(...Object.values(deps));
  await F.apDecisionList({});
  ok(St.ap_list && !St.ap_list.ids.includes("d1") && !St.ap_list.ids.includes("d2") && St.ap_list.ids.includes("n1"), build + ": the saved list leaves Claude's suggestions out (" + (St.ap_list?.ids || []).join(",") + ")");
  const btn = (sent[0]?.o?.buttons || []).flat().find((b) => b.callback_data === "da:list");
  ok(btn && /Approve all 2 /.test(btn.text), build + ": the Approve all button counts only the note and the task (" + (btn && btn.text) + ")");
  ok(/approved one at a time/.test(sent[0]?.text || ""), build + ": the list says the rest are approved one at a time");
  // an old list holding the suggestions: the tap still holds them back
  St.ap_list = { ids: ["n1", "d1", "d2"] }; approved.length = 0;
  const msg = await F.apApproveList({});
  ok(approved.join(",") === "n1" && /2 already done or held back/.test(msg), build + ": a tap on a list holding suggestions approves only the note (" + approved.join(",") + "; " + msg + ")");
  if (!isClient) {
    // Studio: a database blip on the re-check still uses the list as it was posted (already filtered), not nothing
    const sel = deps.select; St.ap_list = { ids: ["n1", "k1"] }; approved.length = 0;
    const F2 = new Function(...Object.keys(deps), src.slice(from, to) + "\nreturn { apApproveList };")(...Object.values({ ...deps, select: async () => { throw new Error("503"); } }));
    await F2.apApproveList({});
    ok(approved.join(",") === "n1,k1", "worker.mjs: Studio's own list still approves when the re-check can't read the cards");
    void sel;
  }
}
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team R29: all passed");
