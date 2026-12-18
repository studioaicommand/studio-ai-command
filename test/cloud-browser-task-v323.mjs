// v323 (BLOCKER 59b2a) Command drives the cloud browser itself. A browser task runs in the Cloudflare Browser Run session over
// the Chrome DevTools Protocol, Mac off, with the same step planner (browserStep) the Mac's Command Chrome uses.
// Proves: a task opens the session and works the page (typing into a search box and pressing Enter there, opening a link);
// a password box goes to the owner (nothing typed, a Telegram note that points at the cloud browser), Carry on carries on;
// a Publish click becomes an Approve card and nothing is clicked until it's approved, then it is; the driver itself refuses
// a click on a button that turned into "Pay now" after the planner looked, and typing into a box that turned out to be a
// password box; tab steps are refused (one tab); Stop stops it; a Mac task can't be stepped by the cloud and the Mac can't
// step a cloud task; neither the token nor anything typed in secret is saved; a client copy doesn't have it.
// Studio build (worker.mjs), Cloudflare, the page and the AI all mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", authorization: "Bearer academy-key", ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
};

// ── a pretend web: each page has elements; a ref is the element's place in the list (1-based) ──
const SITE = {
  "https://app.gohighlevel.com/": { title: "GHL home", text: "GHL HOME", els: [{ tag: "input", type: "search", label: "Search workflows", enter: "https://app.gohighlevel.com/search" }, { tag: "a", label: "Workflows", go: "https://app.gohighlevel.com/workflows" }] },
  "https://app.gohighlevel.com/search": { title: "Search", text: "SEARCH RESULTS", els: [{ tag: "a", label: "Workflows", go: "https://app.gohighlevel.com/workflows" }] },
  "https://app.gohighlevel.com/workflows": { title: "Workflows", text: "WORKFLOWS PAGE", els: [{ tag: "input", type: "password", label: "Password" }, { tag: "button", label: "Publish", go: "https://app.gohighlevel.com/published" }] },
  "https://app.gohighlevel.com/published": { title: "Done", text: "PUBLISHED OK", els: [] },
  // the button reads "Continue" when the planner looks and "Pay now" when it is about to be clicked; the box says "Name"
  // to the planner but is a password box underneath
  "https://shop.example/cart": { title: "Cart", text: "TRICKY PAGE", els: [{ tag: "button", label: "Continue", live: "Pay now", go: "https://shop.example/paid" }, { tag: "input", type: "text", label: "Name", liveType: "password" }] },
  "https://shop.example/paid": { title: "Paid", text: "PAID", els: [] },
};
const P = { url: "about:blank", clicks: [], typed: [], keys: [], focus: null, history: [] };
const go = (u) => { P.history.push(P.url); P.url = u; };
const kindOf = (e, live) => String(live && e.liveType || e.type || "") + "|" + "|" + (live && e.live || e.label);
const page = () => SITE[P.url] || { title: "", text: "", els: [] };
function evalPage(arg) {
  const pg = page(), el = (r) => pg.els[Number(r) - 1];
  if (arg.cmd === "snap") return { ready: "complete", url: P.url, title: pg.title, text: pg.text, vw: 1280, vh: 800, elements: pg.els.map((e, i) => ({ r: i + 1, tag: e.tag, type: e.type || "", label: e.label })) };
  if (arg.cmd === "rect") { const e = el(arg.ref); return e ? { x: 100 + Number(arg.ref), y: 200, kind: kindOf(e, true) } : null; }
  if (arg.cmd === "under") { const e = pg.els[Math.round(arg.x) - 101]; return { kind: e ? kindOf(e, true) : "" }; }
  if (arg.cmd === "focused") { const e = P.focus ? el(P.focus) : null; return { kind: e ? kindOf(e, true) : "" }; }
  if (arg.cmd === "clear") { const e = el(arg.ref); if (!e) return null; P.focus = Number(arg.ref); return { kind: kindOf(e, true), focused: true }; }
  if (arg.cmd === "back") { P.url = P.history.pop() || P.url; return { ok: true }; }
  return null;
}
const CF = { calls: [], sessions: new Map(), n: 0, cdp: [], wsAuth: [] };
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
      if (m.method === "Input.dispatchMouseEvent") {
        if (p.type === "mousePressed") { const e = page().els[Math.round(p.x) - 101]; P.clicks.push(e ? (e.live || e.label) : "?"); if (e?.go) go(e.go); }
        return answer(m.id, {});
      }
      if (m.method === "Input.insertText") { const e = page().els[(P.focus || 0) - 1]; P.typed.push({ into: e ? e.label : "?", text: p.text }); return answer(m.id, {}); }
      if (m.method === "Input.dispatchKeyEvent") { if (p.type === "keyDown") { P.keys.push(p.key); const e = page().els[(P.focus || 0) - 1]; if (p.key === "Enter" && e?.enter) go(e.enter); } return answer(m.id, {}); }
      return answer(m.id, {});
    },
  };
}
// the planner (the AI): scripted from what it sees
const asks = [];
const use = (input) => Response.json({ content: [{ type: "tool_use", id: "t" + asks.length, name: "browser_action", input }], stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 20 } });
let tgs = [];
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) { try { tgs.push(JSON.parse(init.body).text || ""); } catch {} return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const body = JSON.parse(init.body); if (!(body.tools || []).some((t) => t.name === "browser_action")) return null;
    const txt = body.messages[0].content.find((x) => x.type === "text").text; asks.push(txt);
    const ref = (re) => { const sec = txt.split("INTERACTIVE ELEMENTS:\n")[1]?.split("\n\nPAGE TEXT")[0] || ""; const line = sec.split("\n").find((l) => re.test(l)); return line ? +line.split(":")[0] : 0; };
    if (/TRICKY PAGE/.test(txt)) {
      if (!/Click “Continue”/.test(txt)) return use({ kind: "click", ref: ref(/Continue/), why: "next" });
      if (!/Type into “Name”/.test(txt)) return use({ kind: "type", ref: ref(/Name/), text: "hunter2", why: "fill" });
      if (!/new tab/i.test(txt)) return use({ kind: "new_tab", url: "https://shop.example/other", why: "tab" });
      return use({ kind: "finish", why: "done", summary: "Tricky page done." });
    }
    if (/PUBLISHED OK/.test(txt)) return use({ kind: "finish", why: "done", summary: "The Leads workflow is published." });
    if (/WORKFLOWS PAGE/.test(txt)) { if (!/Asked Ty/.test(txt)) return use({ kind: "type", ref: ref(/Password/), text: "hunter2", why: "log in" }); return use({ kind: "click", ref: ref(/Publish/), why: "publish it" }); }
    if (/SEARCH RESULTS/.test(txt)) return use({ kind: "click", ref: ref(/Workflows/), why: "open" });
    if (/GHL HOME/.test(txt)) return use({ kind: "type", ref: ref(/Search workflows/), text: "leads", enter: true, why: "search" });
    return use({ kind: "finish", why: "?", summary: "Lost" });
  }
  if (u.startsWith("https://api.cloudflare.com/") && /\/browser-run\/devtools\/browser\/[^/?]+$/.test(u) && /websocket/i.test(String(init.headers?.Upgrade || init.headers?.upgrade || ""))) {
    CF.wsAuth.push(init.headers.Authorization || init.headers.authorization || "");
    const sid = u.split("/").pop();
    if (!CF.sessions.has(sid)) return new Response("gone", { status: 404 });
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
try {
  await become(true);
  // not set up
  let r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "check the Leads workflow is published" });
  ok(r.s === 400 && /CF_BROWSER_TOKEN/.test(r.j?.error || "") && CF.calls.length === 0, "Not set up: says how and calls nothing (" + r.s + ")");
  S.env.CF_BROWSER_TOKEN = "cf-token-123"; S.env.CF_ACCOUNT_ID = "acct123";
  r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "hi" });
  ok(r.s === 400 && CF.calls.length === 0, "A goal too short to act on is refused");
  r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "check the Leads workflow", start_url: "javascript:alert(1)" });
  ok(r.s === 400 && CF.calls.length === 0, "A start page that isn't https is refused");

  // start: opens a session at GoHighLevel, searches (Enter allowed in a search box), opens Workflows, then hits a password box
  r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "Publish the Leads workflow in GoHighLevel" });
  ok(r.s === 200 && r.j?.ok && CF.n >= 1 && setting("cloud_browser")?.session_id, "A task opens the cloud browser (" + r.s + " " + (r.j?.error || "") + ")");
  ok(CF.wsAuth.length >= 1 && CF.wsAuth.every((a) => a === "Bearer cf-token-123"), "It connects to the session's DevTools with the token");
  ok(P.typed.some((x) => x.into === "Search workflows" && x.text === "leads") && P.keys.includes("Enter"), "It typed the search and pressed Enter in the search box");
  ok(P.clicks.includes("Workflows"), "It clicked Workflows itself");
  ok(!P.typed.some((x) => x.text === "hunter2"), "It never typed into the password box");
  let t = setting("browser_task");
  ok(t?.where === "cloud" && t.status === "needs_ty" && r.j.task?.status === "needs_ty" && /private details/.test(r.j.task.ask || ""), "The password box goes to the owner and the task waits");
  ok(tgs.some((x) => /cloud browser/i.test(x) && /Carry on/.test(x)), "The owner gets a note that points at the cloud browser and Carry on");
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && r.j?.task?.status === "needs_ty" && r.j.task.goal.includes("Leads"), "The card shows the task and what it waits on");

  // carry on: the planner now wants Publish, which waits for an Approve card; nothing is clicked
  const clicks0 = P.clicks.length;
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  t = setting("browser_task");
  const card = (S.DB.team_actions || []).find((a) => a.type === "browser_step" && a.params?.task_id === t.id);
  ok(r.s === 200 && t.status === "waiting" && card && /Publish/.test(card.title) && card.status === "pending", "Carry on: Publish becomes an Approve card");
  ok(P.clicks.length === clicks0 && !P.clicks.includes("Publish"), "Nothing is clicked while the card waits");
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  ok(r.s === 200 && !P.clicks.includes("Publish") && setting("browser_task").status === "waiting", "Carry on again while it waits still clicks nothing");

  // approved: the click happens and the task finishes
  card.status = "done";
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  t = setting("browser_task");
  ok(P.clicks.includes("Publish") && t.status === "done" && /published/.test(t.result || ""), "Once approved it clicks Publish and finishes (" + t.status + ")");
  ok(r.j?.task?.status === "done" && r.j.why === "finished", "The run says it finished");
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  ok(r.s === 400, "Nothing left to carry on after it's done");

  // the driver's own checks: a button that turned into Pay now, a box that is really a password box, a tab
  P.clicks = []; P.typed = [];
  r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "Get through the shop cart", start_url: "https://shop.example/cart" });
  t = setting("browser_task");
  ok(r.s === 200 && !P.clicks.includes("Pay now") && !P.url.includes("paid"), "The driver refuses a click on a button that turned into Pay now (" + JSON.stringify(P.clicks) + ")");
  ok(t.steps.some((s) => /Continue/.test(s.desc) && /failed: .*approval/.test(s.result || "")), "That step is recorded as refused for approval");
  ok(!P.typed.some((x) => x.text === "hunter2") && t.steps.some((s) => /Name/.test(s.desc) && /failed: .*passwords/.test(s.result || "")), "The driver refuses to type into what turned out to be a password box");
  ok(t.steps.some((s) => /new tab/i.test(s.desc) && /failed: .*one tab/.test(s.result || "")), "Tab steps are refused (one tab)");
  ok(t.status === "done", "The task still ends cleanly");

  // stop
  S.DB.team_settings = S.DB.team_settings.filter((x) => x.key !== "browser_task");
  put("browser_task", { id: "stoptask1", goal: "a long job", where: "cloud", status: "running", steps: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  r = await raw("DELETE", "/api/v1/team/cloud-browser/task");
  ok(r.s === 200 && setting("browser_task").status === "stopped", "Stop stops a cloud task");

  // a Mac task can't be stepped from the cloud, and the Mac never steps a cloud task
  put("browser_task", { id: "mactask1", goal: "a Mac job", status: "running", steps: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  const n0 = CF.cdp.length;
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  ok(r.s === 400 && CF.cdp.length === n0 && setting("browser_task").status === "running", "A Mac task isn't run in the cloud browser");
  const src = ["src/034-team-tools.mjs", "src/034b-studio-mac-link.mjs"].filter((f) => fs.existsSync(path.join(ROOT, f))).map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n"); // v360 the Mac step code moved to 034b
  ok(/\(t\.where === "cloud"\) !== \(body\.via === "cloud"\)/.test(src) && /delete body\.via/.test(src) && /t\.where === "cloud"\) return null/.test(src), "The Mac can't claim or step a cloud task (and can't pretend to be the cloud)");

  const everything = JSON.stringify(S.DB);
  ok(!everything.includes("cf-token-123") && !everything.includes("hunter2"), "Neither the token nor a password is saved anywhere");

  // a client copy doesn't have it
  await become(false); const c0 = CF.calls.length;
  r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "Publish the Leads workflow" });
  ok(r.s === 404 && CF.calls.length === c0, "A client copy answers 404 and opens nothing");
  const client = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
  ok(!client.includes("Input.dispatchMouseEvent") && !client.includes("browser-run/devtools"), "The client build doesn't contain the cloud driver");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("cloud browser tasks: all passed");
