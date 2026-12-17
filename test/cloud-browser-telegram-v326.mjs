// v326 (BLOCKER 59b2b3) A browser task asked on Telegram uses the cloud browser when the Mac is off. Proves, through
// /api/v1/telegram/hook and the AI job queue exactly as a real message runs: Ty's own linked chat asking for a browser task
// with no Command Link starts the cloud task (from: telegram, audited as asked on Telegram) and works in the background up to
// the owner's own bit (nothing typed into a password box); a message from another chat id starts nothing (the hook answers
// "private assistant" and no job runs); a wrong hook secret is refused; a Telegram job re-queued by a manual retry is not the
// owner asking and gets the Mac's own answer; a client copy never uses it.
// Studio build (worker.mjs), Telegram, Cloudflare, the page and the AI all mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const WPATH = path.join(ROOT, "worker.mjs");
const S = await startClient(WPATH, 20000 + Math.floor(Math.random() * 20000));
const W = (await import(WPATH + "?ui")).default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const raw = (method, p, body, headers = { authorization: "Bearer academy-key" }) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
const drop = (k) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings.splice(i, 1); };
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
};
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(50); } return f(); };
const sec = async (k) => { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k + "|telegram")); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48); };
// the AI job queue, run the way Cloudflare runs it
const box = []; S.env.COMMAND_QUEUE = { send: async (b) => { box.push(b); } };
const waits = []; const qctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
const drain = async () => { for (const b of box.splice(0)) await W.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, S.env, qctx); };
let upd = 5000;
const say = async (text, chatId = 7, secret) => raw("POST", "/api/v1/telegram/hook", { update_id: ++upd, message: { message_id: upd, date: Math.floor(Date.now() / 1000), chat: { id: chatId }, from: { id: chatId, username: "owner" }, text } }, { "X-Telegram-Bot-Api-Secret-Token": secret || await sec("academy-key") });
let failTaskSave = false, chatAsk = 0, chatNoBt = 0;
// ── a pretend web (same shape as the v323 test) ──
const SITE = {
  "https://app.gohighlevel.com/": { title: "GHL home", text: "GHL HOME", els: [{ tag: "input", type: "search", label: "Search workflows", enter: "https://app.gohighlevel.com/search" }, { tag: "a", label: "Workflows", go: "https://app.gohighlevel.com/workflows" }] },
  "https://app.gohighlevel.com/search": { title: "Search", text: "SEARCH RESULTS", els: [{ tag: "a", label: "Workflows", go: "https://app.gohighlevel.com/workflows" }] },
  "https://app.gohighlevel.com/workflows": { title: "Workflows", text: "WORKFLOWS PAGE", els: [{ tag: "input", type: "password", label: "Password" }, { tag: "button", label: "Publish", go: "https://app.gohighlevel.com/published" }] },
  "https://app.gohighlevel.com/published": { title: "Done", text: "PUBLISHED OK", els: [] },
  // where Publish was approved, the page now has a different button in that place
  "https://app.gohighlevel.com/changed": { title: "Workflows", text: "CHANGED PAGE", els: [{ tag: "a", label: "Home" }, { tag: "button", label: "Delete everything", go: "https://app.gohighlevel.com/deleted" }] },
  "https://app.gohighlevel.com/deleted": { title: "Gone", text: "DELETED", els: [] },
  "https://slow.example/": { title: "Slow", text: "SLOW PAGE", els: [] },
};
const P = { url: "about:blank", clicks: [], typed: [], keys: [], focus: null, history: [] };
const go = (u) => { P.history.push(P.url); P.url = u; };
const kindOf = (e) => String(e.type || "") + "||" + e.label;
const page = () => SITE[P.url] || { title: "", text: "", els: [] };
function evalPage(arg) {
  const pg = page(), el = (r) => pg.els[Number(r) - 1];
  if (arg.cmd === "snap") return { ready: "complete", url: P.url, title: pg.title, text: pg.text, vw: 1280, vh: 800, elements: pg.els.map((e, i) => ({ r: i + 1, tag: e.tag, type: e.type || "", label: e.label })) };
  if (arg.cmd === "rect") { const e = el(arg.ref); return e ? { x: 100 + Number(arg.ref), y: 200, kind: kindOf(e) } : null; }
  if (arg.cmd === "under") { const e = pg.els[Math.round(arg.x) - 101]; return { kind: e ? kindOf(e) : "" }; }
  if (arg.cmd === "focused") { const e = P.focus ? el(P.focus) : null; return { kind: e ? kindOf(e) : "" }; }
  if (arg.cmd === "clear") { const e = el(arg.ref); if (!e) return null; P.focus = Number(arg.ref); return { kind: kindOf(e), focused: true }; }
  if (arg.cmd === "back") { P.url = P.history.pop() || P.url; return { ok: true }; }
  return null;
}
const CF = { calls: [], sessions: new Map(), n: 0, cdp: [], ws: 0 };
function fakeWs() {
  const L = { message: [], close: [] };
  const answer = (id, result, sessionId, error) => setTimeout(() => L.message.forEach((f) => f({ data: JSON.stringify({ id, ...(error ? { error: { message: error } } : { result }), ...(sessionId ? { sessionId } : {}) }) })), 1);
  return {
    accept() {}, addEventListener(t, f) { (L[t] || (L[t] = [])).push(f); }, close() { L.close.forEach((f) => f({})); },
    send(raw) {
      const m = JSON.parse(raw); CF.cdp.push(m);
      const p = m.params || {};
      if (m.method === "Target.attachToTarget") return [...CF.sessions.values()].some((s) => s.some((t) => t.id === p.targetId)) ? answer(m.id, { sessionId: "PS1" }) : answer(m.id, null, null, "No target");
      if (m.method === "Target.getTargets") return answer(m.id, { targetInfos: [] });
      if (m.method === "Runtime.evaluate") { const arg = JSON.parse(p.expression.split("/*@sfarg*/")[1].slice(0, -1)); return answer(m.id, { result: { value: evalPage(arg) } }, m.sessionId); }
      if (m.method === "Page.captureScreenshot") return answer(m.id, { data: "aGVsbG8=" });
      if (m.method === "Page.navigate") { go(p.url); return answer(m.id, { frameId: "F" }); }
      if (m.method === "Input.dispatchMouseEvent") { if (p.type === "mousePressed") { const e = page().els[Math.round(p.x) - 101]; P.clicks.push(e ? e.label : "?"); if (e?.go) go(e.go); } return answer(m.id, {}); }
      if (m.method === "Input.insertText") { const e = page().els[(P.focus || 0) - 1]; P.typed.push({ into: e ? e.label : "?", text: p.text }); return answer(m.id, {}); }
      if (m.method === "Input.dispatchKeyEvent") { if (p.type === "keyDown") { P.keys.push(p.key); const e = page().els[(P.focus || 0) - 1]; if (p.key === "Enter" && e?.enter) go(e.enter); } return answer(m.id, {}); }
      return answer(m.id, {});
    },
  };
}
const asks = []; let slow = 0;
const use = (input) => Response.json({ content: [{ type: "tool_use", id: "t" + asks.length, name: "browser_action", input }], stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 20 } });
const tgs = [];
hooks.before = async (u, m, init) => {
  if (failTaskSave && u.includes("sb-academy.test") && m === "POST" && /team_settings/.test(u) && String(init.body || "").includes('"browser_task"')) return new Response("down", { status: 503 });
  if (u.includes("api.telegram.org")) { try { tgs.push(JSON.parse(init.body).text || ""); } catch {} return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const body = JSON.parse(init.body);
    // Command chat: ask for browser_task once, then answer in words
    // v329 (R31) a client copy's Command chat isn't offered browser_task at all: count those asks too
    if ((body.tools || []).some((t) => t.name === "command_status") && !(body.tools || []).some((t) => t.name === "browser_task")) chatNoBt++;
    if ((body.tools || []).some((t) => t.name === "browser_task")) {
      const lastU = body.messages[body.messages.length - 1];
      const done = Array.isArray(lastU?.content) && lastU.content.some((x) => x.type === "tool_result");
      if (done) return Response.json({ content: [{ type: "text", text: "On it." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 3 } });
      chatAsk++;
      return Response.json({ content: [{ type: "tool_use", id: "cb" + chatAsk, name: "browser_task", input: { goal: "Publish the Leads workflow in GoHighLevel" } }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } });
    }
    if (!(body.tools || []).some((t) => t.name === "browser_action")) return null;
    const txt = body.messages[0].content.find((x) => x.type === "text").text; asks.push(txt);
    if (slow) await sleep(slow);
    const ref = (re) => { const sec = txt.split("INTERACTIVE ELEMENTS:\n")[1]?.split("\n\nPAGE TEXT")[0] || ""; const line = sec.split("\n").find((l) => re.test(l)); return line ? +line.split(":")[0] : 0; };
    if (/SLOW PAGE|CHANGED PAGE|DELETED/.test(txt)) return use({ kind: "finish", why: "done", summary: "Nothing more to do here." });
    if (/PUBLISHED OK/.test(txt)) return use({ kind: "finish", why: "done", summary: "The Leads workflow is published." });
    if (/WORKFLOWS PAGE/.test(txt)) { if (!/Asked Ty/.test(txt)) return use({ kind: "type", ref: ref(/Password/), text: "hunter2", why: "log in" }); return use({ kind: "click", ref: ref(/Publish/), why: "publish it" }); }
    if (/SEARCH RESULTS/.test(txt)) return use({ kind: "click", ref: ref(/Workflows/), why: "open" });
    if (/GHL HOME/.test(txt)) return use({ kind: "type", ref: ref(/Search workflows/), text: "leads", enter: true, why: "search" });
    return use({ kind: "finish", why: "?", summary: "Lost" });
  }
  if (u.startsWith("https://api.cloudflare.com/") && /\/browser-run\/devtools\/browser\/[^/?]+$/.test(u) && /websocket/i.test(String(init.headers?.Upgrade || init.headers?.upgrade || ""))) {
    const sid = u.split("/").pop();
    if (!CF.sessions.has(sid)) return new Response("gone", { status: 404 });
    CF.ws++;
    return { status: 101, webSocket: fakeWs() };
  }
  const mm = u.match(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([^/]+)\/browser-run\/devtools\/browser(\/[^?]*)?(\?.*)?$/);
  if (!mm) return null;
  CF.calls.push({ m, path: mm[2] || "", q: mm[3] || "" });
  const parts = (mm[2] || "").split("/").filter(Boolean);
  if (!parts.length && m === "POST") { const id = "sess-" + (++CF.n) + "-abcdef"; CF.sessions.set(id, []); return Response.json({ sessionId: id }); }
  const sid = parts[0], s = CF.sessions.get(sid);
  if (!s) return Response.json({ success: false }, { status: 404 });
  if (parts[1] === "json" && parts[2] === "new" && m === "PUT") { const url = new URLSearchParams((mm[3] || "").slice(1)).get("url"); const t = { id: "T" + (++CF.n), type: "page", url }; s.push(t); P.url = url; return Response.json(t); }
  if (parts[1] === "json" && parts[2] === "list") return Response.json(s);
  if (parts[1] === "live_view") return Response.json({ success: true, result: { devtoolsFrontendUrl: "https://live.browser.run/ui/view?jwt=x" } });
  if (parts.length === 1 && m === "DELETE") { CF.sessions.delete(sid); return Response.json({}); }
  return Response.json({ success: false }, { status: 400 });
};
const GOAL_TEXT = "Publish the Leads workflow in GoHighLevel";
const reset = async () => { await raw("DELETE", "/api/v1/team/cloud-browser/task"); drop("browser_task"); };
try {
  await become(true);
  S.env.CF_BROWSER_TOKEN = "cf-token-123"; S.env.CF_ACCOUNT_ID = "acct123";
  drop("mac_link");
  ok(String(setting("telegram")?.chat_id) === "7", "Telegram is linked to Ty's chat (7)");

  // 1. Ty asks on Telegram with no Command Link: the cloud browser takes it
  slow = 300;
  let r = await say(GOAL_TEXT);
  ok(r.s === 200 && box.length === 1, "Ty's Telegram message is saved as an AI job (" + r.s + ", " + box.length + " queued)");
  await drain();
  let t = setting("browser_task");
  ok(chatAsk >= 1 && t?.where === "cloud" && t.from === "telegram", "Asked on Telegram with the Mac off, the browser task starts in the cloud browser (" + JSON.stringify(t || null).slice(0, 120) + ")");
  ok(tgs.some((x) => /On it/.test(x)), "Telegram gets the answer");
  ok((S.DB.team_audit || []).some((a) => a.action === "cloud_browser_task" && /on Telegram/.test(a.summary || "")), "The cloud task is in the audit log as asked on Telegram");
  ok(await until(() => setting("browser_task")?.status === "needs_ty"), "In the background it works up to the owner's own bit (the password box) (" + setting("browser_task")?.status + ")");
  ok(!P.typed.some((x) => x.text === "hunter2"), "Nothing is typed into the password box");
  ok(CF.calls.some((c) => c.m === "PUT" && /json\/new/.test(c.path)), "A page opened in the cloud browser");
  await reset();

  // 2. another chat id: "private assistant", no job, nothing started
  let n0 = CF.calls.length, a0 = chatAsk, t0 = tgs.length;
  r = await say(GOAL_TEXT, 99);
  await drain();
  ok(r.s === 200 && box.length === 0 && chatAsk === a0 && !setting("browser_task") && CF.calls.length === n0 && tgs.slice(t0).some((x) => /private assistant/.test(x)), "A message from another chat id starts nothing");

  // 3. a wrong hook secret is refused
  r = await say(GOAL_TEXT, 7, "0".repeat(48));
  await drain();
  ok(r.s === 403 && chatAsk === a0 && !setting("browser_task") && CF.calls.length === n0, "A wrong Telegram secret is refused and starts nothing (" + r.s + ")");

  // 4. a Telegram job re-queued by someone through retry is not the owner asking: the Mac's own answer
  const tj = (S.DB.studio_command_jobs || []).find((j) => j.kind === "telegram" && j.source === "telegram");
  ok(!!tj, "The Telegram job was saved");
  const rid = crypto.randomUUID();
  (S.DB.studio_command_jobs || (S.DB.studio_command_jobs = [])).push({ ...tj, id: rid, status: "queued", source: "manual_retry", params: { ...tj.params, retry_of: tj.id }, result: null });
  box.push({ job_id: rid });
  await drain();
  ok(chatAsk > a0 && !setting("browser_task") && CF.calls.length === n0, "A retried Telegram job (not Ty asking now) never uses the cloud browser");

  // 5. a client copy: Ty's own chat, but never the cloud browser
  await become(false);
  n0 = CF.calls.length; const a1 = chatAsk, b1 = chatNoBt;
  r = await say(GOAL_TEXT);
  await drain();
  ok(r.s === 200 && chatNoBt > b1 && chatAsk === a1 && !setting("browser_task") && CF.calls.length === n0, "A client copy never uses the cloud browser from Telegram (since v329 its AI isn't even offered browser_task)");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("cloud browser telegram v326: all passed");
process.exit(0);
