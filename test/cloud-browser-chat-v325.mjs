// v325 (BLOCKER 59b2b2) Command's chat tool browser_task uses the cloud browser when the Mac can't take it. Proves: with no
// Command Link, a Mac asleep, or a helper too old, the owner's browser_task (through /api/v1/operator/tool, as voice does,
// and through Command chat) starts a cloud task that answers at once and works in the background up to the owner's own bit
// (a password box is never typed into); browser_task_status continue carries it on and Publish still waits for an Approve
// card, nothing clicked; a Mac that's online still gets the task as before (no cloud browser); a second task is refused while
// one runs; a task that can't be saved starts nothing; a team member (manager) never gets the cloud browser, through the
// tool or the chat; no token, a client copy (worker.mjs as a client and the real client build) never use it.
// Studio build (worker.mjs), Cloudflare, the page and the AI all mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const raw = (method, p, body, auth = "Bearer academy-key", origin = S.origin) => new Promise((res, rej) => {
  const u = new URL(origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", authorization: auth, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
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
const tool = (name, args, auth) => raw("POST", "/api/v1/operator/tool", { name, arguments: args }, auth);
// a manager's passkey session, signed the way Command signs one (test key only)
const MID = "0123456789abcdef";
put("members", { users: [{ id: MID, name: "Max Manager", role: "manager", gen: 1, creds: [] }], invites: [], used: [] });
const exp = Date.now() + 36e5;
const msig = crypto.createHmac("sha256", "academy-key|session").update(MID + "|" + exp + "|1").digest("hex").slice(0, 40);
const MANAGER = "Bearer m1." + MID + "." + exp + ".1." + msig;
let failTaskSave = false, chatAsk = 0;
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
const ago = (min) => new Date(Date.now() - min * 6e4).toISOString();
const GOAL = { goal: "Publish the Leads workflow in GoHighLevel", start_url: "https://app.gohighlevel.com/" };
const reset = async () => { await raw("DELETE", "/api/v1/team/cloud-browser/task"); drop("browser_task"); };
try {
  await become(true);
  S.env.CF_BROWSER_TOKEN = "cf-token-123"; S.env.CF_ACCOUNT_ID = "acct123";
  drop("mac_link");

  // 1. no Command Link: the owner's browser_task runs in the cloud browser, answers at once, works in the background
  slow = 400;
  let r = await tool("browser_task", GOAL);
  let t = setting("browser_task");
  ok(r.s === 200 && r.j?.result?.ok === true && r.j.result.where === "cloud" && /cloud browser/.test(r.j.result.note || ""), "No Command Link: the owner's browser_task starts in the cloud browser (" + JSON.stringify(r.j?.result).slice(0, 160) + ")");
  ok(t?.where === "cloud" && t.from === "chat" && t.id === r.j?.result?.task_id && (t.steps || []).length === 0, "It answers before any step is taken (the steps run in the background)");
  ok(await until(() => setting("browser_task")?.status === "needs_ty"), "In the background it works up to the owner's own bit (the password box) (" + setting("browser_task")?.status + ")");
  ok(!P.typed.some((x) => x.text === "hunter2"), "Nothing is typed into the password box");
  // v331 the note follows the saved "needs_ty" (save first, then Telegram), so wait for it like the status (check unchanged)
  ok(await until(() => tgs.some((x) => /cloud browser/i.test(x))), "The owner is told on Telegram to do that bit in the cloud browser");
  ok((S.DB.team_audit || []).some((a) => a.action === "cloud_browser_task" && /Command chat/.test(a.summary || "")), "The cloud task is in the audit log as asked in Command chat");
  ok(CF.calls.some((c) => c.m === "PUT" && /json\/new/.test(c.path) && /gohighlevel/.test(decodeURIComponent(c.q))), "The start page opened in the cloud browser");

  // 2. a second task while this one runs is refused
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  ok(r.j?.result?.ok === false && /already working/.test(r.j.result.error || "") && setting("browser_task").id === t.id, "A second browser task is refused while the cloud one runs");

  // 3. browser_task_status continue (the owner did their bit) carries it on now: Publish waits for an Approve card
  r = await tool("browser_task_status", { continue: true });
  ok(r.j?.result?.continued === true, "browser_task_status continue answers");
  ok(await until(() => (S.DB.team_actions || []).some((a) => a.type === "browser_step" && a.params?.task_id === t.id && a.status === "pending")), "It carries on straight away and Publish becomes an Approve card");
  ok(!P.clicks.includes("Publish"), "Nothing is clicked before the owner approves");
  await reset();

  // 4. Mac asleep, and helper too old: cloud browser too
  put("mac_link", { token_hash: "h", last_seen: ago(60), agent: 8 });
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  ok(r.j?.result?.where === "cloud" && setting("browser_task")?.where === "cloud", "Mac asleep: the task runs in the cloud browser");
  await until(() => !["running"].includes(setting("browser_task")?.status) || false, 3000); await sleep(300); await reset();
  put("mac_link", { token_hash: "h", last_seen: new Date().toISOString(), agent: 1 });
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  ok(r.j?.result?.where === "cloud", "Helper too old: the task runs in the cloud browser");
  await sleep(500); await reset();

  // 5. Mac online: the Mac gets it, as before, and the cloud browser isn't touched
  put("mac_link", { token_hash: "h", last_seen: new Date().toISOString(), agent: 8 });
  let n0 = CF.calls.length;
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  t = setting("browser_task");
  ok(r.j?.result?.ok === true && !r.j.result.where && t?.status === "queued" && t.where !== "cloud" && CF.calls.length === n0, "Mac online: the task goes to the Mac as before, no cloud browser");
  drop("browser_task"); drop("mac_link");

  // 6. a task that can't be saved starts nothing
  failTaskSave = true; n0 = CF.calls.length;
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  failTaskSave = false;
  ok(r.j?.result?.ok === false && /couldn't save/i.test(r.j.result.error || "") && !setting("browser_task") && CF.calls.length === n0, "A task the database won't save starts nothing (" + (r.j?.result?.error || "").slice(0, 80) + ")");

  // 7. a manager never gets the cloud browser: the tool and the chat both get the Mac's own answer
  n0 = CF.calls.length;
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" }, MANAGER);
  ok(r.s === 200 && r.j?.result?.ok === false && /Command Link isn't set up/.test(r.j.result.error || "") && !setting("browser_task") && CF.calls.length === n0, "A manager's browser_task never uses the cloud browser (" + (r.j?.result?.error || r.t).slice(0, 80) + ")");
  r = await raw("POST", "/api/v1/operator/chat", { message: "Publish the Leads workflow in GoHighLevel" }, MANAGER);
  ok(r.s === 200 && chatAsk >= 1 && !setting("browser_task") && CF.calls.length === n0, "…nor through Command chat (" + r.s + ")");

  // 8. the owner's Command chat does use it
  r = await raw("POST", "/api/v1/operator/chat", { message: "Publish the Leads workflow in GoHighLevel" });
  ok(r.s === 200 && setting("browser_task")?.where === "cloud" && (r.j?.tools_used || []).some((x) => /browser_task/.test(JSON.stringify(x))), "The owner's Command chat starts the cloud task (" + JSON.stringify(r.j?.tools_used || []).slice(0, 80) + ")");
  await sleep(500); await reset();

  // 9. no token: the Mac's own answer
  delete S.env.CF_BROWSER_TOKEN; n0 = CF.calls.length;
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  ok(r.j?.result?.ok === false && /Command Link isn't set up/.test(r.j.result.error || "") && !setting("browser_task"), "No cloud browser token: the Mac's own answer, nothing started");
  S.env.CF_BROWSER_TOKEN = "cf-token-123";

  // 10. a client copy never uses it
  await become(false);
  r = await tool("browser_task", { goal: "Look up the Leads pipeline" });
  ok(r.j?.result?.ok === false && !r.j.result.where && !setting("browser_task") && CF.calls.length === n0, "A client copy never uses the cloud browser (" + (r.j?.result?.error || "").slice(0, 60) + ")");
} finally { await S.close(); }

// 11. the real client build: the cloud browser module isn't there, so the owner gets the Mac's own answer
{
  const C = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
  C.env.CF_BROWSER_TOKEN = "cf-token-123"; C.env.CF_ACCOUNT_ID = "acct123";
  const n0 = CF.calls.length;
  try {
    const r = await raw("POST", "/api/v1/operator/tool", { name: "browser_task", arguments: { goal: "Look up the Leads pipeline" } }, "Bearer academy-key", C.origin);
    ok(r.j?.result?.ok === false && !r.j.result.where && !/Not part of this Command/.test(r.j.result.error || "") && CF.calls.length === n0 && !C.DB.team_settings.some((x) => x.key === "browser_task"), "Client build: no cloud browser, the Mac's own answer (" + (r.j?.result?.error || r.t).slice(0, 70) + ")");
  } finally { await C.close(); }
}
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("cloud browser chat v325: all passed");
process.exit(0);
